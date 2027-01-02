"""KIT Installation module API: Configuration (Products & BOM Templates)."""

from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
import shutil
from typing import Any, Dict, List, Optional
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.inventory import InvItem, InvSerial, InvUnit
from app.models.sales import SalesQuotation, SalesQuoteStatus
from app.models.kit_installation import (
    KitBomLine,
    KitBomTemplate,
    KitInstallationComponent,
    KitInstallationRecord,
    KitInstallationStage,
    KitProduct,
    KitVehicleModel,
)
from app.models.user import User
from app.schemas.kit_installation import (
    KitBomImportRequest,
    KitBomLineOut,
    KitBomTemplateCreate,
    KitBomTemplateOut,
    KitBomTemplateUpdate,
    KitFileUploadOut,
    KitImportResult,
    KitInstallationComponentOut,
    KitInstallationCreate,
    KitInstallationOut,
    KitInstallationStageCreate,
    KitInstallationStageOut,
    KitInstallationStageUpdate,
    KitInstallationUpdate,
    KitProductCreate,
    KitProductImportRequest,
    KitProductOut,
    KitProductUpdate,
    KitSalesOrderItemSerialsOut,
    KitSalesOrderVehicleOut,
    KitSerialComponentSlotOut,
    KitSerialComponentsOut,
    KitVehicleModelCreate,
    KitVehicleModelOut,
    KitVehicleModelUpdate,
    KitVerifyComponentIn,
    KitVerifyComponentOut,
)

router = APIRouter(prefix="/kit-installation", tags=["kit-installation"])


def _parse_bool(val: Any, default: bool = False) -> bool:
    """Parse boolean values from spreadsheet/JSON cells."""
    if isinstance(val, bool):
        return val
    if val is None:
        return default
    text = str(val).strip().lower()
    if text in {"1", "true", "yes", "y", "mandatory", "required", "on"}:
        return True
    if text in {"0", "false", "no", "n", "optional", "off", ""}:
        return False
    return default


def _parse_quantity(val: Any, row_idx: int) -> Decimal:
    """Parse and validate a positive numeric quantity."""
    if val is None or str(val).strip() == "":
        return Decimal("1")
    try:
        qty = Decimal(str(val).replace(",", "").strip())
    except InvalidOperation as exc:
        raise ValueError(f"Row {row_idx}: Invalid quantity '{val}'") from exc
    if qty <= 0:
        raise ValueError(f"Row {row_idx}: Quantity must be greater than 0")
    return qty


def _serialize_product(p: KitProduct) -> KitProductOut:
    return KitProductOut(
        id=p.id,
        part_number=p.part_number,
        name=p.name,
        serial_number=p.serial_number,
        uom=p.uom,
        is_serial_mandatory=p.is_serial_mandatory,
        description=p.description,
        inv_item_id=p.inv_item_id,
        inv_item_sku=p.inv_item.sku if p.inv_item else None,
        inv_item_name=p.inv_item.name if p.inv_item else None,
        is_active=p.is_active,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


def _serialize_bom(bom: KitBomTemplate) -> KitBomTemplateOut:
    lines_out = [
        KitBomLineOut(
            id=line.id,
            bom_id=line.bom_id,
            product_id=line.product_id,
            part_number=line.part_number,
            product_name=line.product_name,
            serial_number=line.serial_number,
            quantity=float(line.quantity),
            uom=line.uom,
            is_serial_mandatory=line.is_serial_mandatory,
            sort_order=line.sort_order,
        )
        for line in (bom.lines or [])
    ]
    mandatory_count = sum(1 for ln in lines_out if ln.is_serial_mandatory)
    return KitBomTemplateOut(
        id=bom.id,
        bom_code=bom.bom_code,
        name=bom.name,
        description=bom.description,
        uom=bom.uom,
        version=bom.version,
        is_active=bom.is_active,
        inv_item_id=bom.inv_item_id,
        inv_item_sku=bom.inv_item.sku if bom.inv_item else None,
        inv_item_name=bom.inv_item.name if bom.inv_item else None,
        lines=lines_out,
        line_count=len(lines_out),
        mandatory_serial_count=mandatory_count,
        created_at=bom.created_at,
        updated_at=bom.updated_at,
    )


def _build_unit_name_map(db: Session) -> Dict[str, str]:
    """Return {lowercase_name: canonical_name} for active Units of Measure in Settings."""
    units = db.query(InvUnit).filter(InvUnit.is_active == True).all()  # noqa: E712
    return {u.name.strip().lower(): u.name.strip() for u in units if u.name and u.name.strip()}


def _resolve_unit_name(unit_map: Dict[str, str], raw_uom: Optional[str], context: str) -> str:
    """Match UoM strictly by active InvUnit.name (case-insensitive)."""
    cleaned = (raw_uom or "").strip()
    if not cleaned:
        raise ValueError(f"{context}: UoM is required")
    matched = unit_map.get(cleaned.lower())
    if not matched:
        raise ValueError(
            f"{context}: UoM '{cleaned}' not found in Settings -> Masters -> Units of Measure (must match Name)"
        )
    return matched


def _validate_inv_item_id(db: Session, inv_item_id: Optional[int]) -> Optional[int]:
    if inv_item_id is None:
        return None
    exists = db.query(InvItem.id).filter(InvItem.id == inv_item_id).first()
    if not exists:
        raise HTTPException(status_code=404, detail=f"Inventory item {inv_item_id} not found")
    return inv_item_id


def _validate_product_id(db: Session, product_id: Optional[int]) -> Optional[int]:
    if product_id is None:
        return None
    exists = db.query(KitProduct.id).filter(KitProduct.id == product_id).first()
    if not exists:
        raise HTTPException(status_code=404, detail=f"Kit product {product_id} not found")
    return product_id


# ---------------------------------------------------------------------------
# Products Endpoints
# ---------------------------------------------------------------------------
@router.get("/products", response_model=List[KitProductOut])
def list_kit_products(
    search: Optional[str] = Query(None),
    is_active: Optional[bool] = Query(None),
    is_serial_mandatory: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(KitProduct)
    if is_active is not None:
        query = query.filter(KitProduct.is_active == is_active)
    if is_serial_mandatory is not None:
        query = query.filter(KitProduct.is_serial_mandatory == is_serial_mandatory)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                KitProduct.part_number.ilike(term),
                KitProduct.name.ilike(term),
                KitProduct.serial_number.ilike(term),
            )
        )
    products = query.order_by(KitProduct.part_number.asc()).all()
    return [_serialize_product(p) for p in products]


@router.post("/products", response_model=KitProductOut, status_code=status.HTTP_201_CREATED)
def create_kit_product(
    payload: KitProductCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = (
        db.query(KitProduct)
        .filter(KitProduct.part_number == payload.part_number)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Product with Part Number '{payload.part_number}' already exists",
        )
    _validate_inv_item_id(db, payload.inv_item_id)
    unit_map = _build_unit_name_map(db)
    try:
        resolved_uom = _resolve_unit_name(unit_map, payload.uom, "Product")
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err

    product = KitProduct(
        part_number=payload.part_number,
        name=payload.name,
        serial_number=payload.serial_number,
        uom=resolved_uom,
        is_serial_mandatory=payload.is_serial_mandatory,
        description=payload.description,
        inv_item_id=payload.inv_item_id,
        is_active=payload.is_active,
        created_by_id=current_user.id,
    )
    db.add(product)
    db.commit()
    db.refresh(product)
    return _serialize_product(product)


@router.put("/products/{product_id}", response_model=KitProductOut)
def update_kit_product(
    product_id: int,
    payload: KitProductUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    product = db.query(KitProduct).filter(KitProduct.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    data = payload.model_dump(exclude_unset=True)
    if "part_number" in data and data["part_number"] is not None:
        cleaned_pn = data["part_number"].strip()
        if not cleaned_pn:
            raise HTTPException(status_code=422, detail="Part Number cannot be empty")
        dup = (
            db.query(KitProduct)
            .filter(KitProduct.part_number == cleaned_pn, KitProduct.id != product_id)
            .first()
        )
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Product with Part Number '{cleaned_pn}' already exists",
            )
        data["part_number"] = cleaned_pn

    if "name" in data and data["name"] is not None:
        data["name"] = data["name"].strip()
        if not data["name"]:
            raise HTTPException(status_code=422, detail="Product Name cannot be empty")

    if "uom" in data and data["uom"] is not None:
        unit_map = _build_unit_name_map(db)
        try:
            data["uom"] = _resolve_unit_name(unit_map, data["uom"], "Product")
        except ValueError as err:
            raise HTTPException(status_code=422, detail=str(err)) from err

    if "serial_number" in data:
        data["serial_number"] = (data["serial_number"] or "").strip() or None

    if "inv_item_id" in data:
        _validate_inv_item_id(db, data["inv_item_id"])

    for key, value in data.items():
        setattr(product, key, value)

    db.commit()
    db.refresh(product)
    return _serialize_product(product)


@router.delete("/products/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_kit_product(
    product_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    product = db.query(KitProduct).filter(KitProduct.id == product_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    db.delete(product)
    db.commit()
    return None


@router.post("/products/import", response_model=KitImportResult)
def import_kit_products(
    payload: KitProductImportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not payload.rows:
        raise HTTPException(status_code=400, detail="No rows provided for import")

    _validate_inv_item_id(db, payload.inv_item_id)
    result = KitImportResult()
    unit_map = _build_unit_name_map(db)
    seen_in_batch: Dict[str, KitProduct] = {}

    for idx, row in enumerate(payload.rows, start=1):
        part_number = str(row.get("part_number") or "").strip()
        name = str(row.get("name") or row.get("product_name") or "").strip()
        if not part_number:
            result.errors.append(f"Row {idx}: Part Number is required")
            continue
        if not name:
            result.errors.append(f"Row {idx}: Product Name is required")
            continue

        try:
            uom = _resolve_unit_name(unit_map, str(row.get("uom") or ""), f"Row {idx}")
        except ValueError as err:
            result.errors.append(str(err))
            continue

        serial_number = str(row.get("serial_number") or "").strip() or None
        is_serial_mandatory = _parse_bool(row.get("is_serial_mandatory"), default=False)
        description = str(row.get("description") or "").strip() or None

        existing = seen_in_batch.get(part_number) or (
            db.query(KitProduct).filter(KitProduct.part_number == part_number).first()
        )
        if existing:
            if payload.duplicate_mode == "UPDATE":
                existing.name = name
                existing.serial_number = serial_number
                existing.uom = uom
                existing.is_serial_mandatory = is_serial_mandatory
                if description is not None:
                    existing.description = description
                result.updated_count += 1
            else:
                result.skipped_count += 1
        else:
            product = KitProduct(
                part_number=part_number,
                name=name,
                serial_number=serial_number,
                uom=uom,
                is_serial_mandatory=is_serial_mandatory,
                description=description,
                is_active=True,
                created_by_id=current_user.id,
            )
            db.add(product)
            seen_in_batch[part_number] = product
            result.created_count += 1

    if result.errors:
        db.rollback()
        raise HTTPException(status_code=422, detail="; ".join(result.errors[:10]))

    db.commit()
    return result


# ---------------------------------------------------------------------------
# Installation Records Endpoints
# ---------------------------------------------------------------------------
KIT_UPLOADS_DIR = Path(__file__).resolve().parents[3] / "uploads" / "kit_installation"
ALLOWED_UPLOAD_EXTS = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".doc", ".docx", ".xlsx", ".xls", ".csv"}


def _generate_installation_number(db: Session) -> str:
    year = datetime.now(timezone.utc).year
    prefix = f"INST-{year}-"
    last = (
        db.query(KitInstallationRecord.installation_number)
        .filter(KitInstallationRecord.installation_number.like(f"{prefix}%"))
        .order_by(KitInstallationRecord.id.desc())
        .first()
    )
    seq = 1
    if last and last[0]:
        try:
            seq = int(last[0].replace(prefix, "")) + 1
        except ValueError:
            seq = (db.query(KitInstallationRecord).count() or 0) + 1
    return f"{prefix}{seq:04d}"


def _serialize_installation(inst: KitInstallationRecord) -> KitInstallationOut:
    comps = [
        KitInstallationComponentOut(
            id=c.id,
            installation_id=c.installation_id,
            bom_line_id=c.bom_line_id,
            part_number=c.part_number,
            product_name=c.product_name,
            serial_number=c.serial_number,
            quantity=float(c.quantity),
            uom=c.uom,
            is_serial_mandatory=c.is_serial_mandatory,
            sort_order=c.sort_order,
        )
        for c in (inst.components or [])
    ]
    return KitInstallationOut(
        id=inst.id,
        installation_number=inst.installation_number,
        status=inst.status,
        bom_id=inst.bom_id,
        bom_code=inst.bom.bom_code if inst.bom else None,
        bom_name=inst.bom.name if inst.bom else None,
        sales_order_id=inst.sales_order_id,
        vehicle_number=inst.vehicle_number,
        invoice_number=inst.invoice_number,
        customer_name=inst.customer_name,
        contact_number=inst.contact_number,
        product_name=inst.product_name,
        vehicle_model=inst.vehicle_model,
        vehicle_year=inst.vehicle_year,
        installation_scheduled=inst.installation_scheduled,
        chassis_number=inst.chassis_number,
        engine_number=inst.engine_number,
        kit_number=inst.kit_number,
        retro_fitment_centre=inst.retro_fitment_centre,
        installation_completed_on=inst.installation_completed_on,
        odometer_reading=inst.odometer_reading,
        prir_form_url=inst.prir_form_url,
        prir_form_name=inst.prir_form_name,
        final_qc_url=inst.final_qc_url,
        final_qc_name=inst.final_qc_name,
        notes=inst.notes,
        components=comps,
        created_at=inst.created_at,
        updated_at=inst.updated_at,
    )


def _is_completed_status(db: Session, status_val: str) -> bool:
    if (status_val or "").strip().upper() == "COMPLETED":
        return True
    stage = (
        db.query(KitInstallationStage)
        .filter(func.lower(KitInstallationStage.key) == (status_val or "").strip().lower())
        .first()
    )
    return bool(stage and stage.is_completed)


def _validate_installation_completion(db: Session, status_val: str, components: list) -> None:
    if _is_completed_status(db, status_val):
        missing = [
            f"{c.part_number} ({c.product_name})"
            for c in components
            if c.is_serial_mandatory and not (c.serial_number or "").strip()
        ]
        if missing:
            raise HTTPException(
                status_code=422,
                detail=f"Mandatory Serial Number missing for: {', '.join(missing[:5])}",
            )


def _find_kit_serial_record(
    db: Session, kit_number: Optional[str], bom_id: Optional[int] = None
) -> Optional[InvSerial]:
    cleaned = (kit_number or "").strip()
    if not cleaned:
        return None
    if bom_id is not None:
        bom = db.get(KitBomTemplate, bom_id)
        if bom and bom.inv_item_id:
            rec = (
                db.query(InvSerial)
                .filter(
                    InvSerial.item_id == bom.inv_item_id,
                    func.lower(InvSerial.serial_no) == cleaned.lower(),
                )
                .first()
            )
            if rec is not None:
                return rec
    candidates = (
        db.query(InvSerial)
        .filter(func.lower(InvSerial.serial_no) == cleaned.lower())
        .order_by(InvSerial.id.desc())
        .all()
    )
    for c in candidates:
        if c.bom_components:
            return c
    return candidates[0] if candidates else None


def _expected_component_serial_counts(serial_rec: InvSerial) -> dict[str, Counter[str]]:
    """Build multiset of expected inwarded serials keyed by lowercase part_number."""
    by_part: dict[str, Counter[str]] = {}
    for bc in serial_rec.bom_components or []:
        sn = (bc.serial_no or "").strip()
        if not sn:
            continue
        part_key = (bc.part_number or "").strip().lower()
        by_part.setdefault(part_key, Counter())[sn.lower()] += 1
    return by_part


def _validate_kit_linked_component_serials(
    db: Session,
    *,
    kit_number: Optional[str],
    bom_id: Optional[int],
    components: list,
    is_completed: bool,
) -> None:
    """Enforce that scanned component serials match the inwarded KIT serial snapshot."""
    serial_rec = _find_kit_serial_record(db, kit_number, bom_id=bom_id)
    if serial_rec is None or not serial_rec.bom_components:
        return

    expected_by_part = _expected_component_serial_counts(serial_rec)
    if not expected_by_part:
        return

    remaining_by_part: dict[str, Counter[str]] = {
        k: Counter(v) for k, v in expected_by_part.items()
    }
    for comp in components:
        part_key = (comp.part_number or "").strip().lower()
        if part_key not in remaining_by_part:
            continue
        sn = (comp.serial_number or "").strip()
        if not sn:
            if is_completed:
                raise HTTPException(
                    status_code=422,
                    detail=f"Not matched for '{comp.product_name}' ({comp.part_number}) — please scan the linked components.",
                )
            continue
        sn_key = sn.lower()
        if remaining_by_part[part_key][sn_key] <= 0:
            raise HTTPException(
                status_code=422,
                detail=f"Not matched for '{comp.product_name}' ({comp.part_number}): '{sn}' — please scan the linked components.",
            )
        remaining_by_part[part_key][sn_key] -= 1

    if is_completed:
        unscanned = sum(sum(c.values()) for c in remaining_by_part.values())
        if unscanned > 0:
            raise HTTPException(
                status_code=422,
                detail="Not matched — please scan all linked components for this KIT number before completing.",
            )


@router.get("/kit-serial/{kit_number}/components", response_model=KitSerialComponentsOut)
def get_kit_serial_components(
    kit_number: str,
    bom_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return BOM components linked to an inwarded KIT serial WITHOUT plaintext serials."""
    serial_rec = _find_kit_serial_record(db, kit_number, bom_id=bom_id)
    if serial_rec is None:
        return KitSerialComponentsOut(
            kit_number=kit_number.strip(),
            found_in_inventory=False,
            has_linked_components=False,
            slots=[],
        )

    comps = list(serial_rec.bom_components or [])
    if not comps:
        return KitSerialComponentsOut(
            kit_number=serial_rec.serial_no,
            found_in_inventory=True,
            has_linked_components=False,
            slots=[],
        )

    first = comps[0]
    slots = [
        KitSerialComponentSlotOut(
            bom_id=c.bom_id,
            bom_line_id=c.bom_line_id,
            bom_code=c.bom_code,
            bom_name=c.bom_name,
            bom_version=c.bom_version,
            part_number=c.part_number,
            product_name=c.product_name,
            uom=c.uom,
            unit_index=c.unit_index,
            is_serial_mandatory=bool(c.is_serial_mandatory),
            has_linked_serial=bool((c.serial_no or "").strip()),
            serial_no=(c.serial_no or "").strip() or None,
        )
        for c in comps
    ]
    return KitSerialComponentsOut(
        kit_number=serial_rec.serial_no,
        found_in_inventory=True,
        has_linked_components=True,
        bom_id=first.bom_id,
        bom_code=first.bom_code,
        bom_name=first.bom_name,
        bom_version=first.bom_version,
        slots=slots,
    )


@router.post("/kit-serial/{kit_number}/verify-component", response_model=KitVerifyComponentOut)
def verify_kit_component_serial(
    kit_number: str,
    payload: KitVerifyComponentIn,
    bom_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Verify a scanned component serial against the inwarded KIT serial snapshot."""
    serial_rec = _find_kit_serial_record(db, kit_number, bom_id=bom_id)
    if serial_rec is None or not serial_rec.bom_components:
        return KitVerifyComponentOut(
            matched=True,
            message="No inwarded component serials linked; manual entry accepted.",
        )

    expected_by_part = _expected_component_serial_counts(serial_rec)
    part_key = payload.part_number.strip().lower()
    expected_counter = expected_by_part.get(part_key)
    if not expected_counter:
        return KitVerifyComponentOut(
            matched=True,
            message="Component has no linked serial constraint.",
        )

    scanned_key = payload.serial_number.strip().lower()
    if expected_counter[scanned_key] <= 0:
        return KitVerifyComponentOut(
            matched=False,
            message="Not matched — please scan the linked components",
        )

    used_count = sum(
        1 for s in (payload.already_scanned or []) if (s or "").strip().lower() == scanned_key
    )
    if expected_counter[scanned_key] - used_count <= 0:
        return KitVerifyComponentOut(
            matched=False,
            message="Not matched — serial already scanned on another line; please scan the remaining linked component",
        )

    return KitVerifyComponentOut(matched=True, message="Matched")


@router.post("/installations/upload", response_model=KitFileUploadOut)
def upload_installation_document(
    doc_type: str = Query("general", pattern="^(prir_form|final_qc|general)$"),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_UPLOAD_EXTS))}",
        )
    target_dir = KIT_UPLOADS_DIR / doc_type
    target_dir.mkdir(parents=True, exist_ok=True)
    unique_name = f"{uuid.uuid4().hex}{ext}"
    dest = target_dir / unique_name
    with dest.open("wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
    return KitFileUploadOut(
        url=f"/uploads/kit_installation/{doc_type}/{unique_name}",
        filename=file.filename or unique_name,
    )


@router.get("/installations", response_model=List[KitInstallationOut])
def list_installations(
    search: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    completed_only: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(KitInstallationRecord)
    if completed_only:
        completed_keys = [
            st.key.lower()
            for st in db.query(KitInstallationStage).filter(KitInstallationStage.is_completed == True).all()  # noqa: E712
        ]
        if "completed" not in completed_keys:
            completed_keys.append("completed")
        query = query.filter(func.lower(KitInstallationRecord.status).in_(completed_keys))
    if status_filter and status_filter.strip():
        query = query.filter(
            func.lower(KitInstallationRecord.status) == status_filter.strip().lower()
        )
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                KitInstallationRecord.installation_number.ilike(term),
                KitInstallationRecord.vehicle_number.ilike(term),
                KitInstallationRecord.invoice_number.ilike(term),
                KitInstallationRecord.customer_name.ilike(term),
                KitInstallationRecord.contact_number.ilike(term),
                KitInstallationRecord.chassis_number.ilike(term),
                KitInstallationRecord.engine_number.ilike(term),
                KitInstallationRecord.vehicle_model.ilike(term),
                KitInstallationRecord.retro_fitment_centre.ilike(term),
                KitInstallationRecord.kit_number.ilike(term),
                KitInstallationRecord.product_name.ilike(term),
                KitInstallationRecord.components.any(
                    or_(
                        KitInstallationComponent.serial_number.ilike(term),
                        KitInstallationComponent.part_number.ilike(term),
                        KitInstallationComponent.product_name.ilike(term),
                    )
                ),
            )
        )
    records = query.order_by(KitInstallationRecord.id.desc()).all()
    return [_serialize_installation(r) for r in records]


@router.get("/installations/{installation_id}", response_model=KitInstallationOut)
def get_installation(
    installation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    inst = (
        db.query(KitInstallationRecord)
        .filter(KitInstallationRecord.id == installation_id)
        .first()
    )
    if not inst:
        raise HTTPException(status_code=404, detail="Installation record not found")
    return _serialize_installation(inst)


@router.post("/installations", response_model=KitInstallationOut, status_code=status.HTTP_201_CREATED)
def create_installation(
    payload: KitInstallationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if payload.bom_id is not None:
        bom = db.query(KitBomTemplate).filter(KitBomTemplate.id == payload.bom_id).first()
        if not bom:
            raise HTTPException(status_code=404, detail=f"BOM template {payload.bom_id} not found")

    _validate_installation_completion(db, payload.status, payload.components)
    _validate_kit_linked_component_serials(
        db,
        kit_number=payload.kit_number,
        bom_id=payload.bom_id,
        components=payload.components,
        is_completed=_is_completed_status(db, payload.status),
    )

    inst = KitInstallationRecord(
        installation_number=_generate_installation_number(db),
        status=payload.status,
        bom_id=payload.bom_id,
        sales_order_id=payload.sales_order_id,
        vehicle_number=(payload.vehicle_number or "").strip() or None,
        invoice_number=(payload.invoice_number or "").strip() or None,
        customer_name=payload.customer_name,
        contact_number=(payload.contact_number or "").strip() or None,
        product_name=(payload.product_name or "").strip() or None,
        vehicle_model=(payload.vehicle_model or "").strip() or None,
        vehicle_year=(payload.vehicle_year or "").strip() or None,
        installation_scheduled=payload.installation_scheduled,
        chassis_number=(payload.chassis_number or "").strip() or None,
        engine_number=(payload.engine_number or "").strip() or None,
        kit_number=(payload.kit_number or "").strip() or None,
        retro_fitment_centre=(payload.retro_fitment_centre or "").strip() or None,
        installation_completed_on=payload.installation_completed_on,
        odometer_reading=(payload.odometer_reading or "").strip() or None,
        prir_form_url=payload.prir_form_url,
        prir_form_name=payload.prir_form_name,
        final_qc_url=payload.final_qc_url,
        final_qc_name=payload.final_qc_name,
        notes=payload.notes,
        created_by_id=current_user.id,
    )
    for idx, comp in enumerate(payload.components):
        inst.components.append(
            KitInstallationComponent(
                bom_line_id=comp.bom_line_id,
                part_number=comp.part_number,
                product_name=comp.product_name,
                serial_number=(comp.serial_number or "").strip() or None,
                quantity=comp.quantity,
                uom=comp.uom,
                is_serial_mandatory=comp.is_serial_mandatory,
                sort_order=comp.sort_order if comp.sort_order else idx,
            )
        )

    db.add(inst)
    db.commit()
    db.refresh(inst)
    return _serialize_installation(inst)


@router.put("/installations/{installation_id}", response_model=KitInstallationOut)
def update_installation(
    installation_id: int,
    payload: KitInstallationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    inst = (
        db.query(KitInstallationRecord)
        .filter(KitInstallationRecord.id == installation_id)
        .first()
    )
    if not inst:
        raise HTTPException(status_code=404, detail="Installation record not found")

    data = payload.model_dump(exclude_unset=True)
    if "bom_id" in data and data["bom_id"] is not None:
        bom = db.query(KitBomTemplate).filter(KitBomTemplate.id == data["bom_id"]).first()
        if not bom:
            raise HTTPException(status_code=404, detail=f"BOM template {data['bom_id']} not found")

    next_status = data.get("status", inst.status)
    next_components = payload.components if payload.components is not None else inst.components
    _validate_installation_completion(db, next_status, next_components)
    _validate_kit_linked_component_serials(
        db,
        kit_number=data.get("kit_number", inst.kit_number),
        bom_id=data.get("bom_id", inst.bom_id),
        components=next_components,
        is_completed=_is_completed_status(db, next_status),
    )

    scalar_fields = (
        "status",
        "bom_id",
        "sales_order_id",
        "vehicle_number",
        "invoice_number",
        "customer_name",
        "contact_number",
        "product_name",
        "vehicle_model",
        "vehicle_year",
        "installation_scheduled",
        "chassis_number",
        "engine_number",
        "kit_number",
        "retro_fitment_centre",
        "installation_completed_on",
        "odometer_reading",
        "prir_form_url",
        "prir_form_name",
        "final_qc_url",
        "final_qc_name",
        "notes",
    )
    for field in scalar_fields:
        if field in data:
            val = data[field]
            if isinstance(val, str) and field != "notes":
                val = val.strip() or None
                if field == "customer_name" and not val:
                    raise HTTPException(status_code=422, detail="Customer Name cannot be empty")
            setattr(inst, field, val)

    if payload.components is not None:
        inst.components.clear()
        db.flush()
        for idx, comp in enumerate(payload.components):
            inst.components.append(
                KitInstallationComponent(
                    bom_line_id=comp.bom_line_id,
                    part_number=comp.part_number,
                    product_name=comp.product_name,
                    serial_number=(comp.serial_number or "").strip() or None,
                    quantity=comp.quantity,
                    uom=comp.uom,
                    is_serial_mandatory=comp.is_serial_mandatory,
                    sort_order=comp.sort_order if comp.sort_order else idx,
                )
            )

    db.commit()
    db.refresh(inst)
    return _serialize_installation(inst)


@router.delete("/installations/{installation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_installation(
    installation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    inst = (
        db.query(KitInstallationRecord)
        .filter(KitInstallationRecord.id == installation_id)
        .first()
    )
    if not inst:
        raise HTTPException(status_code=404, detail="Installation record not found")
    db.delete(inst)
    db.commit()
    return None


# ---------------------------------------------------------------------------
# Configurable Status Pills (Stages) Endpoints
# ---------------------------------------------------------------------------
@router.get("/stages", response_model=List[KitInstallationStageOut])
def list_installation_stages(
    enabled_only: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(KitInstallationStage)
    if enabled_only:
        query = query.filter(KitInstallationStage.enabled == True)  # noqa: E712
    stages = query.order_by(
        KitInstallationStage.order_index.asc(), KitInstallationStage.id.asc()
    ).all()

    counts_rows = (
        db.query(func.lower(KitInstallationRecord.status), func.count(KitInstallationRecord.id))
        .group_by(func.lower(KitInstallationRecord.status))
        .all()
    )
    counts_map = {k: cnt for k, cnt in counts_rows if k}

    return [
        KitInstallationStageOut(
            id=st.id,
            key=st.key,
            label=st.label,
            color=st.color,
            order_index=st.order_index,
            enabled=st.enabled,
            is_completed=st.is_completed,
            count=counts_map.get(st.key.lower(), 0),
            created_at=st.created_at,
            updated_at=st.updated_at,
        )
        for st in stages
    ]


@router.post("/stages", response_model=KitInstallationStageOut, status_code=status.HTTP_201_CREATED)
def create_installation_stage(
    payload: KitInstallationStageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = (
        db.query(KitInstallationStage)
        .filter(func.lower(KitInstallationStage.key) == payload.key.strip().lower())
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Status pill with key '{payload.key}' already exists",
        )
    stage = KitInstallationStage(
        key=payload.key.strip().lower(),
        label=payload.label.strip(),
        color=payload.color.strip() if payload.color else None,
        order_index=payload.order_index,
        enabled=payload.enabled,
        is_completed=payload.is_completed,
    )
    db.add(stage)
    db.commit()
    db.refresh(stage)
    return KitInstallationStageOut(
        id=stage.id,
        key=stage.key,
        label=stage.label,
        color=stage.color,
        order_index=stage.order_index,
        enabled=stage.enabled,
        is_completed=stage.is_completed,
        count=0,
        created_at=stage.created_at,
        updated_at=stage.updated_at,
    )


@router.put("/stages/{stage_id}", response_model=KitInstallationStageOut)
def update_installation_stage(
    stage_id: int,
    payload: KitInstallationStageUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stage = db.query(KitInstallationStage).filter(KitInstallationStage.id == stage_id).first()
    if not stage:
        raise HTTPException(status_code=404, detail="Status pill not found")

    data = payload.model_dump(exclude_unset=True)
    if "label" in data and data["label"] is not None:
        stage.label = data["label"].strip()
    if "color" in data:
        stage.color = data["color"].strip() if data["color"] else None
    if "order_index" in data and data["order_index"] is not None:
        stage.order_index = data["order_index"]
    if "enabled" in data and data["enabled"] is not None:
        stage.enabled = data["enabled"]
    if "is_completed" in data and data["is_completed"] is not None:
        stage.is_completed = data["is_completed"]

    db.commit()
    db.refresh(stage)
    cnt = (
        db.query(func.count(KitInstallationRecord.id))
        .filter(func.lower(KitInstallationRecord.status) == stage.key.lower())
        .scalar()
        or 0
    )
    return KitInstallationStageOut(
        id=stage.id,
        key=stage.key,
        label=stage.label,
        color=stage.color,
        order_index=stage.order_index,
        enabled=stage.enabled,
        is_completed=stage.is_completed,
        count=cnt,
        created_at=stage.created_at,
        updated_at=stage.updated_at,
    )


@router.delete("/stages/{stage_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_installation_stage(
    stage_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stage = db.query(KitInstallationStage).filter(KitInstallationStage.id == stage_id).first()
    if not stage:
        raise HTTPException(status_code=404, detail="Status pill not found")
    db.delete(stage)
    db.commit()
    return None


# ---------------------------------------------------------------------------
# Sales Order Vehicle Lookup (ONLY Sales Orders: status == CONFIRMED)
# ---------------------------------------------------------------------------
@router.get("/sales-orders/vehicles", response_model=List[KitSalesOrderVehicleOut])
def list_sales_order_vehicles(
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return vehicles from Sales Orders ONLY (status == CONFIRMED, excluding Quotes & Invoices)."""
    query = db.query(SalesQuotation).filter(
        SalesQuotation.status == SalesQuoteStatus.CONFIRMED,
        SalesQuotation.vehicle_number.isnot(None),
        SalesQuotation.vehicle_number != "",
    )
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                SalesQuotation.vehicle_number.ilike(term),
                SalesQuotation.order_no.ilike(term),
                SalesQuotation.customer_name.ilike(term),
            )
        )
    orders = query.order_by(SalesQuotation.id.desc()).all()

    boms = db.query(KitBomTemplate).filter(KitBomTemplate.is_active == True).all()  # noqa: E712
    bom_by_item_id = {b.inv_item_id: b.id for b in boms if b.inv_item_id is not None}
    bom_by_name = {b.name.strip().lower(): b.id for b in boms if b.name}

    order_ids = [so.id for so in orders]
    serials_by_so: dict[int, list[InvSerial]] = {}
    if order_ids:
        for ser in (
            db.query(InvSerial)
            .filter(InvSerial.sales_order_id.in_(order_ids))
            .order_by(InvSerial.id.asc())
            .all()
        ):
            if ser.sales_order_id is not None:
                serials_by_so.setdefault(ser.sales_order_id, []).append(ser)

    results: List[KitSalesOrderVehicleOut] = []
    for so in orders:
        first_line = so.lines[0] if so.lines else None
        product_name = (
            first_line.product_name
            if first_line and first_line.product_name
            else (so.template.name if so.template else None)
        )
        matched_bom_id = None
        if first_line and first_line.item_id and first_line.item_id in bom_by_item_id:
            matched_bom_id = bom_by_item_id[first_line.item_id]
        elif product_name and product_name.strip().lower() in bom_by_name:
            matched_bom_id = bom_by_name[product_name.strip().lower()]

        so_serials = serials_by_so.get(so.id, [])
        allocated_kit_number: Optional[str] = None
        if so_serials:
            # Prefer a serial matching a BOM-linked item or having inwarded BOM components
            preferred = next(
                (s for s in so_serials if s.item_id in bom_by_item_id or s.bom_components),
                so_serials[0],
            )
            allocated_kit_number = preferred.serial_no
            if matched_bom_id is None and preferred.item_id in bom_by_item_id:
                matched_bom_id = bom_by_item_id[preferred.item_id]
        elif so.lines:
            for ln in so.lines:
                raw_sns = (ln.serial_numbers or "").strip()
                if raw_sns:
                    allocated_kit_number = raw_sns.split(",")[0].strip() or None
                    if allocated_kit_number:
                        break

        # Build item-wise allocated serial numbers (combining SalesQuotationLine.serial_numbers + InvSerial)
        serials_by_item: dict[int, list[str]] = {}
        for s_rec in so_serials:
            if s_rec.item_id is not None and s_rec.serial_no:
                serials_by_item.setdefault(s_rec.item_id, []).append(s_rec.serial_no.strip())

        item_serials_out: List[KitSalesOrderItemSerialsOut] = []
        seen_item_keys: set[tuple[Optional[int], str]] = set()
        for ln in (so.lines or []):
            ln_name = (ln.product_name or "").strip()
            ln_bom_id = None
            if ln.item_id and ln.item_id in bom_by_item_id:
                ln_bom_id = bom_by_item_id[ln.item_id]
            elif ln_name and ln_name.lower() in bom_by_name:
                ln_bom_id = bom_by_name[ln_name.lower()]

            combined_sns: List[str] = []
            for raw_tok in (ln.serial_numbers or "").replace("\n", ",").split(","):
                tok = raw_tok.strip()
                if tok and tok not in combined_sns:
                    combined_sns.append(tok)
            if ln.item_id and ln.item_id in serials_by_item:
                for tok in serials_by_item[ln.item_id]:
                    if tok and tok not in combined_sns:
                        combined_sns.append(tok)

            seen_item_keys.add((ln.item_id, ln_name.lower()))
            item_serials_out.append(
                KitSalesOrderItemSerialsOut(
                    item_id=ln.item_id,
                    product_name=ln_name or "Item",
                    bom_id=ln_bom_id,
                    serial_numbers=combined_sns,
                )
            )

        # Include any InvSerial allocated to this SO whose item_id wasn't in so.lines
        for item_id, sns in serials_by_item.items():
            if not any(k[0] == item_id for k in seen_item_keys):
                ln_bom_id = bom_by_item_id.get(item_id)
                item_serials_out.append(
                    KitSalesOrderItemSerialsOut(
                        item_id=item_id,
                        product_name=f"Item #{item_id}",
                        bom_id=ln_bom_id,
                        serial_numbers=list(dict.fromkeys(sns)),
                    )
                )

        results.append(
            KitSalesOrderVehicleOut(
                sales_order_id=so.id,
                order_no=so.order_no,
                invoice_no=so.invoice_no,
                vehicle_number=so.vehicle_number or "",
                customer_name=so.customer_name,
                contact_number=so.customer_phone,
                product_name=product_name,
                bom_id=matched_bom_id,
                kit_number=allocated_kit_number,
                vehicle_year=so.vehicle_year,
                chassis_number=so.chassis_number,
                items=item_serials_out,
            )
        )
    return results


# ---------------------------------------------------------------------------
# Configurable Vehicle Models Endpoints
# ---------------------------------------------------------------------------
@router.get("/vehicle-models", response_model=List[KitVehicleModelOut])
def list_kit_vehicle_models(
    is_active: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(KitVehicleModel)
    if is_active is not None:
        query = query.filter(KitVehicleModel.is_active == is_active)
    return query.order_by(KitVehicleModel.name.asc()).all()


@router.post("/vehicle-models", response_model=KitVehicleModelOut, status_code=status.HTTP_201_CREATED)
def create_kit_vehicle_model(
    payload: KitVehicleModelCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = (
        db.query(KitVehicleModel)
        .filter(func.lower(KitVehicleModel.name) == payload.name.strip().lower())
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Vehicle Model '{payload.name}' already exists",
        )
    vm = KitVehicleModel(
        name=payload.name.strip(),
        make=(payload.make or "").strip() or None,
        is_active=payload.is_active,
    )
    db.add(vm)
    db.commit()
    db.refresh(vm)
    return vm


@router.put("/vehicle-models/{model_id}", response_model=KitVehicleModelOut)
def update_kit_vehicle_model(
    model_id: int,
    payload: KitVehicleModelUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    vm = db.query(KitVehicleModel).filter(KitVehicleModel.id == model_id).first()
    if not vm:
        raise HTTPException(status_code=404, detail="Vehicle Model not found")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        cleaned = data["name"].strip()
        if not cleaned:
            raise HTTPException(status_code=422, detail="Vehicle Model name cannot be empty")
        dup = (
            db.query(KitVehicleModel)
            .filter(func.lower(KitVehicleModel.name) == cleaned.lower(), KitVehicleModel.id != model_id)
            .first()
        )
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Vehicle Model '{cleaned}' already exists",
            )
        vm.name = cleaned
    if "make" in data:
        vm.make = (data["make"] or "").strip() or None
    if "is_active" in data and data["is_active"] is not None:
        vm.is_active = data["is_active"]
    db.commit()
    db.refresh(vm)
    return vm


@router.delete("/vehicle-models/{model_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_kit_vehicle_model(
    model_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    vm = db.query(KitVehicleModel).filter(KitVehicleModel.id == model_id).first()
    if not vm:
        raise HTTPException(status_code=404, detail="Vehicle Model not found")
    db.delete(vm)
    db.commit()
    return None


# ---------------------------------------------------------------------------
# BOM Templates Endpoints
# ---------------------------------------------------------------------------
@router.get("/boms", response_model=List[KitBomTemplateOut])
def list_kit_boms(
    search: Optional[str] = Query(None),
    is_active: Optional[bool] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(KitBomTemplate)
    if is_active is not None:
        query = query.filter(KitBomTemplate.is_active == is_active)
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                KitBomTemplate.bom_code.ilike(term),
                KitBomTemplate.name.ilike(term),
            )
        )
    boms = query.order_by(KitBomTemplate.bom_code.asc()).all()
    return [_serialize_bom(b) for b in boms]


@router.get("/boms/{bom_id}", response_model=KitBomTemplateOut)
def get_kit_bom(
    bom_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    bom = db.query(KitBomTemplate).filter(KitBomTemplate.id == bom_id).first()
    if not bom:
        raise HTTPException(status_code=404, detail="BOM template not found")
    return _serialize_bom(bom)


@router.post("/boms", response_model=KitBomTemplateOut, status_code=status.HTTP_201_CREATED)
def create_kit_bom(
    payload: KitBomTemplateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = (
        db.query(KitBomTemplate)
        .filter(KitBomTemplate.bom_code == payload.bom_code)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"BOM template with code '{payload.bom_code}' already exists",
        )

    _validate_inv_item_id(db, payload.inv_item_id)
    unit_map = _build_unit_name_map(db)
    try:
        resolved_bom_uom = _resolve_unit_name(unit_map, payload.uom, "BOM Header")
        resolved_line_uoms = [
            _resolve_unit_name(unit_map, line_in.uom, f"Line {idx + 1}")
            for idx, line_in in enumerate(payload.lines)
        ]
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err

    bom = KitBomTemplate(
        bom_code=payload.bom_code,
        name=payload.name,
        description=payload.description,
        uom=resolved_bom_uom,
        version=payload.version,
        is_active=payload.is_active,
        inv_item_id=payload.inv_item_id,
        created_by_id=current_user.id,
    )
    for idx, line_in in enumerate(payload.lines):
        _validate_product_id(db, line_in.product_id)
        bom.lines.append(
            KitBomLine(
                product_id=line_in.product_id,
                part_number=line_in.part_number,
                product_name=line_in.product_name,
                serial_number=line_in.serial_number,
                quantity=line_in.quantity,
                uom=resolved_line_uoms[idx],
                is_serial_mandatory=line_in.is_serial_mandatory,
                sort_order=line_in.sort_order if line_in.sort_order else idx,
            )
        )

    db.add(bom)
    db.commit()
    db.refresh(bom)
    return _serialize_bom(bom)


@router.put("/boms/{bom_id}", response_model=KitBomTemplateOut)
def update_kit_bom(
    bom_id: int,
    payload: KitBomTemplateUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    bom = db.query(KitBomTemplate).filter(KitBomTemplate.id == bom_id).first()
    if not bom:
        raise HTTPException(status_code=404, detail="BOM template not found")

    data = payload.model_dump(exclude_unset=True)
    if "bom_code" in data and data["bom_code"] is not None:
        cleaned_code = data["bom_code"].strip()
        if not cleaned_code:
            raise HTTPException(status_code=422, detail="BOM Code cannot be empty")
        dup = (
            db.query(KitBomTemplate)
            .filter(KitBomTemplate.bom_code == cleaned_code, KitBomTemplate.id != bom_id)
            .first()
        )
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"BOM template with code '{cleaned_code}' already exists",
            )
        bom.bom_code = cleaned_code

    if "inv_item_id" in data:
        _validate_inv_item_id(db, data["inv_item_id"])
        bom.inv_item_id = data["inv_item_id"]

    unit_map = _build_unit_name_map(db)
    for field in ("name", "description", "uom", "version", "is_active"):
        if field in data and data[field] is not None:
            val = data[field].strip() if isinstance(data[field], str) else data[field]
            if field == "uom":
                try:
                    val = _resolve_unit_name(unit_map, val, "BOM Header")
                except ValueError as err:
                    raise HTTPException(status_code=422, detail=str(err)) from err
            setattr(bom, field, val)
        elif field == "description" and "description" in data:
            bom.description = data["description"]

    if payload.lines is not None:
        try:
            resolved_line_uoms = [
                _resolve_unit_name(unit_map, line_in.uom, f"Line {idx + 1}")
                for idx, line_in in enumerate(payload.lines)
            ]
        except ValueError as err:
            raise HTTPException(status_code=422, detail=str(err)) from err
        bom.lines.clear()
        db.flush()
        for idx, line_in in enumerate(payload.lines):
            _validate_product_id(db, line_in.product_id)
            bom.lines.append(
                KitBomLine(
                    product_id=line_in.product_id,
                    part_number=line_in.part_number,
                    product_name=line_in.product_name,
                    serial_number=line_in.serial_number,
                    quantity=line_in.quantity,
                    uom=resolved_line_uoms[idx],
                    is_serial_mandatory=line_in.is_serial_mandatory,
                    sort_order=line_in.sort_order if line_in.sort_order else idx,
                )
            )

    db.commit()
    db.refresh(bom)
    return _serialize_bom(bom)


@router.delete("/boms/{bom_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_kit_bom(
    bom_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    bom = db.query(KitBomTemplate).filter(KitBomTemplate.id == bom_id).first()
    if not bom:
        raise HTTPException(status_code=404, detail="BOM template not found")
    db.delete(bom)
    db.commit()
    return None


@router.post("/boms/import", response_model=KitImportResult)
def import_kit_boms(
    payload: KitBomImportRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Import BOM template lines from mapped Excel/CSV rows.

    Supports both:
    - Single BOM import (using payload.bom_code & payload.bom_name)
    - Multi-BOM import (if rows provide bom_code / bom_name)
    """
    if not payload.rows:
        raise HTTPException(status_code=400, detail="No rows provided for BOM import")

    _validate_inv_item_id(db, payload.inv_item_id)
    result = KitImportResult()
    unit_map = _build_unit_name_map(db)
    try:
        resolved_bom_uom = _resolve_unit_name(unit_map, payload.bom_uom, "BOM Header")
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err

    default_code = (payload.bom_code or "").strip()
    default_name = (payload.bom_name or "").strip()

    grouped_rows: Dict[str, Dict[str, Any]] = {}
    for idx, row in enumerate(payload.rows, start=1):
        row_bom_code = str(row.get("bom_code") or default_code).strip()
        row_bom_name = str(row.get("bom_name") or default_name or row_bom_code).strip()

        if not row_bom_code:
            result.errors.append(f"Row {idx}: BOM Code is required")
            continue

        part_number = str(row.get("part_number") or "").strip()
        product_name = str(row.get("product_name") or row.get("name") or "").strip()
        if not part_number:
            result.errors.append(f"Row {idx}: Part Number is required")
            continue
        if not product_name:
            result.errors.append(f"Row {idx}: Product Name is required")
            continue

        try:
            quantity = _parse_quantity(row.get("quantity"), idx)
            uom = _resolve_unit_name(unit_map, str(row.get("uom") or ""), f"Row {idx}")
        except ValueError as err:
            result.errors.append(str(err))
            continue

        serial_number = str(row.get("serial_number") or "").strip() or None
        is_serial_mandatory = _parse_bool(row.get("is_serial_mandatory"), default=False)

        if row_bom_code not in grouped_rows:
            grouped_rows[row_bom_code] = {
                "name": row_bom_name,
                "lines": [],
            }
        grouped_rows[row_bom_code]["lines"].append(
            {
                "part_number": part_number,
                "product_name": product_name,
                "serial_number": serial_number,
                "quantity": quantity,
                "uom": uom,
                "is_serial_mandatory": is_serial_mandatory,
            }
        )

    if result.errors or not grouped_rows:
        db.rollback()
        raise HTTPException(
            status_code=422,
            detail="; ".join(result.errors[:10]) if result.errors else "No valid BOM rows found",
        )

    product_cache: Dict[str, KitProduct] = {
        p.part_number: p for p in db.query(KitProduct).all()
    }

    for bom_code, group in grouped_rows.items():
        bom = db.query(KitBomTemplate).filter(KitBomTemplate.bom_code == bom_code).first()
        if bom is None:
            bom = KitBomTemplate(
                bom_code=bom_code,
                name=group["name"],
                description=payload.description,
                uom=resolved_bom_uom,
                version=(payload.bom_version or "1.0").strip() or "1.0",
                is_active=True,
                inv_item_id=payload.inv_item_id,
                created_by_id=current_user.id,
            )
            db.add(bom)
            db.flush()
            result.boms_created += 1
        else:
            if payload.replace_existing_lines:
                bom.lines.clear()
                db.flush()
            result.boms_updated += 1

        start_order = len(bom.lines)
        for offset, line_data in enumerate(group["lines"]):
            pn = line_data["part_number"]
            product = product_cache.get(pn)
            if product is None and payload.auto_create_products:
                product = KitProduct(
                    part_number=pn,
                    name=line_data["product_name"],
                    serial_number=line_data["serial_number"],
                    uom=line_data["uom"],
                    is_serial_mandatory=line_data["is_serial_mandatory"],
                    is_active=True,
                    created_by_id=current_user.id,
                )
                db.add(product)
                db.flush()
                product_cache[pn] = product
                result.created_count += 1

            bom.lines.append(
                KitBomLine(
                    product_id=product.id if product else None,
                    part_number=pn,
                    product_name=line_data["product_name"],
                    serial_number=line_data["serial_number"],
                    quantity=line_data["quantity"],
                    uom=line_data["uom"],
                    is_serial_mandatory=line_data["is_serial_mandatory"],
                    sort_order=start_order + offset,
                )
            )
            result.lines_imported += 1

    db.commit()
    return result
