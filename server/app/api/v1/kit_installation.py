"""KIT Installation module API: Configuration (Products & BOM Templates)."""

from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.inventory import InvItem, InvUnit
from app.models.kit_installation import KitBomLine, KitBomTemplate, KitProduct
from app.models.user import User
from app.schemas.kit_installation import (
    KitBomImportRequest,
    KitBomLineOut,
    KitBomTemplateCreate,
    KitBomTemplateOut,
    KitBomTemplateUpdate,
    KitImportResult,
    KitProductCreate,
    KitProductImportRequest,
    KitProductOut,
    KitProductUpdate,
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
