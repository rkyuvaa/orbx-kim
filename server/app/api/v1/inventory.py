"""Inventory module API (vehicle-service spare parts & consumables)."""

from datetime import date, datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_permission
from app.db.session import get_db
from app.models.inventory import (
    InvAdjustment,
    InvAdjustmentType,
    InvApprovalRule,
    InvBrand,
    InvCategory,
    InvDocStatus,
    InvGoodsReceipt,
    InvGoodsReceiptLine,
    InvGoodsReceiptLineBomSerial,
    InvIssue,
    InvItem,
    InvLocation,
    InvMoveType,
    InvPurchaseOrder,
    InvPurchaseRequest,
    InvReturn,
    InvReturnType,
    InvSerial,
    InvSerialBomComponent,
    InvSerialStatus,
    InvStockBalance,
    InvStockMove,
    InvStore,
    InvSupplier,
    InvTaxRate,
    InvTransfer,
    InvUnit,
)
from app.models.kit_installation import KitBomTemplate
from app.models.user import User
from app.models.vehicle_service import VSComplaint
from app.schemas.inventory import (
    InvAdjImportRequest,
    InvAdjustmentCreate,
    InvAdjustmentLineCreate,
    InvAdjustmentOut,
    InvAdjustmentUpdate,
    InvApprovalRuleCreate,
    InvApprovalRuleOut,
    InvApprovalRuleUpdate,
    InvBomPdfItemOut,
    InvBomPdfParseOut,
    InvBomSerialIn,
    InvBrandCreate,
    InvBrandOut,
    InvBrandUpdate,
    InvCategoryCreate,
    InvCategoryOut,
    InvCategoryUpdate,
    InvDashboardOut,
    InvDocImportResult,
    InvGoodsReceiptCreate,
    InvGoodsReceiptLineCreate,
    InvGoodsReceiptOut,
    InvGoodsReceiptUpdate,
    InvGrImportRequest,
    InvGrPdfConfirmRequest,
    InvGrPdfParsedRow,
    InvGrPdfPreviewResponse,
    InvIssuedToJob,
    InvIssueCreate,
    InvIssueMarkDoneRequest,
    InvIssueOut,
    InvIssueUpdate,
    InvItemBomSlotOut,
    InvItemBomSummaryOut,
    InvItemCreate,
    InvItemImportRequest,
    InvItemImportResult,
    InvItemOut,
    InvItemUpdate,
    InvLocationCreate,
    InvLocationOut,
    InvLocationUpdate,
    InvLowStockItem,
    InvNonMovingRow,
    InvPendingDoc,
    InvPurchaseOrderCreate,
    InvPurchaseOrderLineOut,
    InvPurchaseOrderOut,
    InvPurchaseOrderUpdate,
    InvPurchaseRequestCreate,
    InvPurchaseRequestLineOut,
    InvPurchaseRequestOut,
    InvPurchaseRequestUpdate,
    InvRecentMove,
    InvReturnCreate,
    InvReturnOut,
    InvReturnUpdate,
    InvSerialBomComponentsUpdate,
    InvSerialOut,
    InvStockBalanceOut,
    InvStockMoveOut,
    InvStoreCreate,
    InvStoreOut,
    InvStoreUpdate,
    InvSupplierCreate,
    InvSupplierOut,
    InvSupplierUpdate,
    InvTaxRateCreate,
    InvTaxRateOut,
    InvTaxRateUpdate,
    InvTransferCreate,
    InvTransferOut,
    InvTransferUpdate,
    InvUnitCreate,
    InvUnitOut,
    InvUnitUpdate,
    InvUsageRow,
    InvValuationRow,
)
from app.services.document_numbering import generate_next_document_number
from app.services import inventory_service

router = APIRouter(prefix="/inventory", tags=["inventory"])


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ===========================================================================
# Configuration masters
# ===========================================================================
@router.get("/stores", response_model=List[InvStoreOut])
def list_stores(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_configuration")),
):
    return db.query(InvStore).order_by(InvStore.name.asc()).all()


@router.post("/stores", response_model=InvStoreOut, status_code=status.HTTP_201_CREATED)
def create_store(
    payload: InvStoreCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_configuration")),
):
    if db.query(InvStore).filter(InvStore.code == payload.code).first():
        raise HTTPException(status_code=400, detail="Store code already exists")
    obj = InvStore(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/stores/{store_id}", response_model=InvStoreOut)
def update_store(
    store_id: int,
    payload: InvStoreUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_configuration")),
):
    obj = db.get(InvStore, store_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Store not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_default") is True:
        db.query(InvLocation).filter(InvLocation.id != location_id).update({InvLocation.is_default: False})
    for k, v in data.items():
        setattr(obj, k, v)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/stores/{store_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_store(
    store_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_configuration")),
):
    obj = db.get(InvStore, store_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Store not found")
    db.delete(obj)
    db.commit()


@router.get("/locations", response_model=List[InvLocationOut])
def list_locations(
    store_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_configuration")),
):
    q = db.query(InvLocation)
    if store_id is not None:
        q = q.filter(InvLocation.store_id == store_id)
    return q.order_by(InvLocation.name.asc()).all()


@router.post("/locations", response_model=InvLocationOut, status_code=status.HTTP_201_CREATED)
def create_location(
    payload: InvLocationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_configuration")),
):
    if not db.get(InvStore, payload.store_id):
        raise HTTPException(status_code=404, detail="Store not found")
    if payload.is_default:
        db.query(InvLocation).update({InvLocation.is_default: False})
    obj = InvLocation(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/locations/{location_id}", response_model=InvLocationOut)
def update_location(
    location_id: int,
    payload: InvLocationUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_configuration")),
):
    obj = db.get(InvLocation, location_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Location not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_default") is True:
        db.query(InvLocation).filter(InvLocation.id != location_id).update({InvLocation.is_default: False})
    for k, v in data.items():
        setattr(obj, k, v)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/locations/{location_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_location(
    location_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_configuration")),
):
    obj = db.get(InvLocation, location_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Location not found")
    db.delete(obj)
    db.commit()


@router.get("/categories", response_model=List[InvCategoryOut])
def list_categories(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_configuration")),
):
    return db.query(InvCategory).order_by(InvCategory.name.asc()).all()


@router.post("/categories", response_model=InvCategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: InvCategoryCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_configuration")),
):
    if db.query(InvCategory).filter(InvCategory.code == payload.code).first():
        raise HTTPException(status_code=400, detail="Category code already exists")
    obj = InvCategory(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/categories/{category_id}", response_model=InvCategoryOut)
def update_category(
    category_id: int,
    payload: InvCategoryUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_configuration")),
):
    obj = db.get(InvCategory, category_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Category not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_default") is True:
        db.query(InvLocation).filter(InvLocation.id != location_id).update({InvLocation.is_default: False})
    for k, v in data.items():
        setattr(obj, k, v)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_configuration")),
):
    obj = db.get(InvCategory, category_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Category not found")
    db.delete(obj)
    db.commit()


@router.get("/units", response_model=List[InvUnitOut])
def list_units(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_configuration")),
):
    return db.query(InvUnit).order_by(InvUnit.name.asc()).all()


@router.post("/units", response_model=InvUnitOut, status_code=status.HTTP_201_CREATED)
def create_unit(
    payload: InvUnitCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_configuration")),
):
    if db.query(InvUnit).filter(InvUnit.code == payload.code).first():
        raise HTTPException(status_code=400, detail="Unit code already exists")
    obj = InvUnit(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/units/{unit_id}", response_model=InvUnitOut)
def update_unit(
    unit_id: int,
    payload: InvUnitUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_configuration")),
):
    obj = db.get(InvUnit, unit_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Unit not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_default") is True:
        db.query(InvLocation).filter(InvLocation.id != location_id).update({InvLocation.is_default: False})
    for k, v in data.items():
        setattr(obj, k, v)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/units/{unit_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_unit(
    unit_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_configuration")),
):
    obj = db.get(InvUnit, unit_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Unit not found")
    db.delete(obj)
    db.commit()


@router.get("/brands", response_model=List[InvBrandOut])
def list_brands(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_configuration")),
):
    return db.query(InvBrand).order_by(InvBrand.name.asc()).all()


@router.post("/brands", response_model=InvBrandOut, status_code=status.HTTP_201_CREATED)
def create_brand(
    payload: InvBrandCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_configuration")),
):
    obj = InvBrand(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/brands/{brand_id}", response_model=InvBrandOut)
def update_brand(
    brand_id: int,
    payload: InvBrandUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_configuration")),
):
    obj = db.get(InvBrand, brand_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Brand not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_default") is True:
        db.query(InvLocation).filter(InvLocation.id != location_id).update({InvLocation.is_default: False})
    for k, v in data.items():
        setattr(obj, k, v)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/brands/{brand_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_brand(
    brand_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_configuration")),
):
    obj = db.get(InvBrand, brand_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Brand not found")
    db.delete(obj)
    db.commit()


@router.get("/suppliers", response_model=List[InvSupplierOut])
def list_suppliers(
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_configuration")),
):
    q = db.query(InvSupplier)
    if search:
        s = f"%{search}%"
        q = q.filter(or_(InvSupplier.name.ilike(s), InvSupplier.code.ilike(s)))
    return q.order_by(InvSupplier.name.asc()).all()


@router.post("/suppliers", response_model=InvSupplierOut, status_code=status.HTTP_201_CREATED)
def create_supplier(
    payload: InvSupplierCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_configuration")),
):
    if db.query(InvSupplier).filter(InvSupplier.code == payload.code).first():
        raise HTTPException(status_code=400, detail="Supplier code already exists")
    obj = InvSupplier(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/suppliers/{supplier_id}", response_model=InvSupplierOut)
def update_supplier(
    supplier_id: int,
    payload: InvSupplierUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_configuration")),
):
    obj = db.get(InvSupplier, supplier_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Supplier not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_default") is True:
        db.query(InvLocation).filter(InvLocation.id != location_id).update({InvLocation.is_default: False})
    for k, v in data.items():
        setattr(obj, k, v)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/suppliers/{supplier_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_supplier(
    supplier_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_configuration")),
):
    obj = db.get(InvSupplier, supplier_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Supplier not found")
    db.delete(obj)
    db.commit()


@router.get("/tax-rates", response_model=List[InvTaxRateOut])
def list_tax_rates(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_configuration")),
):
    return db.query(InvTaxRate).order_by(InvTaxRate.name.asc()).all()


@router.post("/tax-rates", response_model=InvTaxRateOut, status_code=status.HTTP_201_CREATED)
def create_tax_rate(
    payload: InvTaxRateCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_configuration")),
):
    obj = InvTaxRate(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/tax-rates/{tax_id}", response_model=InvTaxRateOut)
def update_tax_rate(
    tax_id: int,
    payload: InvTaxRateUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_configuration")),
):
    obj = db.get(InvTaxRate, tax_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Tax rate not found")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_default") is True:
        db.query(InvLocation).filter(InvLocation.id != location_id).update({InvLocation.is_default: False})
    for k, v in data.items():
        setattr(obj, k, v)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/tax-rates/{tax_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_tax_rate(
    tax_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_configuration")),
):
    obj = db.get(InvTaxRate, tax_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Tax rate not found")
    db.delete(obj)
    db.commit()


# ---------------------------------------------------------------------------
# Purchase approval rules (value-based)
# ---------------------------------------------------------------------------
@router.get("/approval-rules", response_model=List[InvApprovalRuleOut])
def list_approval_rules(
    doc_type: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_configuration")),
):
    q = db.query(InvApprovalRule)
    if doc_type:
        q = q.filter(InvApprovalRule.doc_type == doc_type.upper())
    return q.order_by(InvApprovalRule.doc_type.asc(), InvApprovalRule.min_amount.asc()).all()


@router.post("/approval-rules", response_model=InvApprovalRuleOut, status_code=status.HTTP_201_CREATED)
def create_approval_rule(
    payload: InvApprovalRuleCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_configuration")),
):
    if payload.max_amount is not None and payload.max_amount < payload.min_amount:
        raise HTTPException(status_code=400, detail="max_amount must be >= min_amount")
    obj = InvApprovalRule(**payload.model_dump())
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/approval-rules/{rule_id}", response_model=InvApprovalRuleOut)
def update_approval_rule(
    rule_id: int,
    payload: InvApprovalRuleUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_configuration")),
):
    obj = db.get(InvApprovalRule, rule_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Approval rule not found")
    data = payload.model_dump(exclude_unset=True)
    new_min = data.get("min_amount", float(obj.min_amount))
    new_max = data.get("max_amount", float(obj.max_amount) if obj.max_amount is not None else None)
    if new_max is not None and new_max < new_min:
        raise HTTPException(status_code=400, detail="max_amount must be >= min_amount")
    for k, v in data.items():
        setattr(obj, k, v)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/approval-rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_approval_rule(
    rule_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_configuration")),
):
    obj = db.get(InvApprovalRule, rule_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Approval rule not found")
    db.delete(obj)
    db.commit()


# ===========================================================================
# Item master (parts & consumables catalogue)
# ===========================================================================
@router.get("/items", response_model=List[InvItemOut])
def list_items(
    search: Optional[str] = None,
    category_id: Optional[int] = None,
    is_active: Optional[bool] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_stock")),
):
    q = db.query(InvItem)
    if is_active is not None:
        q = q.filter(InvItem.is_active == is_active)
    if category_id is not None:
        q = q.filter(InvItem.category_id == category_id)
    if search:
        s = f"%{search}%"
        q = q.filter(or_(InvItem.name.ilike(s), InvItem.sku.ilike(s)))
    items = q.order_by(InvItem.name.asc()).all()
    qty_map = inventory_service.available_qty_by_item(db)
    result: List[InvItemOut] = []
    for it in items:
        out = InvItemOut.model_validate(it)
        out.current_stock_qty = qty_map.get(it.id, 0.0)
        result.append(out)
    return result


def _get_active_bom_for_item(db: Session, item_id: int) -> Optional[KitBomTemplate]:
    """Return the latest active BOM template linked to this InvItem, if any."""
    return (
        db.query(KitBomTemplate)
        .filter(KitBomTemplate.inv_item_id == item_id, KitBomTemplate.is_active.is_(True))
        .order_by(KitBomTemplate.id.desc())
        .first()
    )


def _expand_bom_slots(bom: KitBomTemplate) -> List[InvItemBomSlotOut]:
    """Expand BOM lines into individual serial slots (expanding integer qty > 1 when mandatory)."""
    slots: List[InvItemBomSlotOut] = []
    for ln in bom.lines:
        qty_float = float(ln.quantity or 1)
        is_whole = qty_float >= 1 and abs(qty_float - round(qty_float)) < 1e-6
        slot_count = int(round(qty_float)) if (ln.is_serial_mandatory and is_whole) else 1
        for unit_idx in range(1, slot_count + 1):
            slots.append(
                InvItemBomSlotOut(
                    bom_id=bom.id,
                    bom_line_id=ln.id,
                    bom_code=bom.bom_code,
                    bom_name=bom.name,
                    bom_version=bom.version,
                    part_number=ln.part_number,
                    product_name=ln.product_name,
                    uom=ln.uom,
                    unit_index=unit_idx,
                    is_serial_mandatory=bool(ln.is_serial_mandatory),
                )
            )
    return slots


@router.get("/items/{item_id}/bom", response_model=InvItemBomSummaryOut)
def get_item_bom(
    item_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_stock")),
):
    """Return the active BOM template and expanded serial slots for an InvItem."""
    item = db.get(InvItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    bom = _get_active_bom_for_item(db, item_id)
    if not bom:
        bom = (
            db.query(KitBomTemplate)
            .filter(
                KitBomTemplate.is_active.is_(True),
                or_(
                    KitBomTemplate.name.ilike(item.name),
                    KitBomTemplate.bom_code.ilike(item.name),
                ),
            )
            .order_by(KitBomTemplate.id.desc())
            .first()
        )
    if not bom:
        return InvItemBomSummaryOut(has_bom=False, slots=[])
    return InvItemBomSummaryOut(
        has_bom=True,
        bom_id=bom.id,
        bom_code=bom.bom_code,
        bom_name=bom.name,
        bom_version=bom.version,
        slots=_expand_bom_slots(bom),
    )


@router.post("/items", response_model=InvItemOut, status_code=status.HTTP_201_CREATED)
def create_item(
    payload: InvItemCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_stock")),
):
    data = payload.model_dump()
    if not (data.get("name") or "").strip():
        raise HTTPException(status_code=400, detail="Product Name is required")
    if not data.get("category_id"):
        raise HTTPException(status_code=400, detail="Category is required")
    if not data.get("unit_id"):
        raise HTTPException(status_code=400, detail="Unit is required")
    if not (data.get("item_type") or "").strip():
        raise HTTPException(status_code=400, detail="Type is required")
    if not (data.get("tracking_mode") or "").strip():
        raise HTTPException(status_code=400, detail="Inventory Tracking is required")
    if data.get("sales_price") is None:
        raise HTTPException(status_code=400, detail="Sales Price is required")
    if not (data.get("hsn_sac_code") or "").strip():
        raise HTTPException(status_code=400, detail="HSN/SAC Code is required")
    sku = (data.get("sku") or "").strip()
    if not sku:
        sku = generate_next_document_number(
            db, "inventory_item", default_prefix="ITEM-", default_padding=4
        )
    data["sku"] = sku
    if db.query(InvItem).filter(InvItem.sku == sku).first():
        raise HTTPException(status_code=400, detail="SKU already exists")

    barcode = (data.get("barcode") or "").strip() or None
    data["barcode"] = barcode
    if barcode and db.query(InvItem).filter(InvItem.barcode == barcode).first():
        raise HTTPException(status_code=400, detail="Barcode already exists")

    obj = InvItem(**data)
    db.add(obj)
    db.commit()
    db.refresh(obj)
    out = InvItemOut.model_validate(obj)
    out.current_stock_qty = 0.0
    return out


@router.patch("/items/{item_id}", response_model=InvItemOut)
def update_item(
    item_id: int,
    payload: InvItemUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_stock")),
):
    obj = db.get(InvItem, item_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Item not found")
    data = payload.model_dump(exclude_unset=True)
    # SKU is auto-generated and not editable from the form
    data.pop("sku", None)
    if "barcode" in data:
        barcode = (data["barcode"] or "").strip() or None
        data["barcode"] = barcode
        if barcode:
            dup = (
                db.query(InvItem)
                .filter(InvItem.barcode == barcode, InvItem.id != item_id)
                .first()
            )
            if dup:
                raise HTTPException(status_code=400, detail="Barcode already exists")
    for k, v in data.items():
        setattr(obj, k, v)
    db.commit()
    db.refresh(obj)
    qty_map = inventory_service.available_qty_by_item(db)
    out = InvItemOut.model_validate(obj)
    out.current_stock_qty = qty_map.get(obj.id, 0.0)
    return out


def _delete_or_archive_item(db: Session, obj: InvItem) -> None:
    from app.models.inventory import (
        InvAdjustmentLine,
        InvGoodsReceiptLine,
        InvIssueLine,
        InvPurchaseOrderLine,
        InvPurchaseRequestLine,
        InvReturnLine,
        InvStockMove,
        InvTransferLine,
    )
    from app.models.sales import SalesQuotationLine, SalesTemplateLine
    from app.models.kit_installation import KitBomTemplate
    from app.models.vehicle_service import VSComponentHistory

    in_use = any(
        db.query(model.id).filter(col == obj.id).first() is not None
        for model, col in (
            (InvPurchaseRequestLine, InvPurchaseRequestLine.item_id),
            (InvPurchaseOrderLine, InvPurchaseOrderLine.item_id),
            (InvGoodsReceiptLine, InvGoodsReceiptLine.item_id),
            (InvIssueLine, InvIssueLine.item_id),
            (InvReturnLine, InvReturnLine.item_id),
            (InvTransferLine, InvTransferLine.item_id),
            (InvAdjustmentLine, InvAdjustmentLine.item_id),
            (InvStockMove, InvStockMove.item_id),
            (SalesQuotationLine, SalesQuotationLine.item_id),
            (SalesTemplateLine, SalesTemplateLine.item_id),
            (KitBomTemplate, KitBomTemplate.inv_item_id),
            (VSComponentHistory, VSComponentHistory.item_id),
        )
    )
    if in_use:
        # Soft-delete (archive) so existing transactions and historical records retain their product data
        obj.is_active = False
        db.add(obj)
    else:
        db.delete(obj)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_item(
    item_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_stock")),
):
    obj = db.get(InvItem, item_id)
    if not obj:
        raise HTTPException(status_code=404, detail="Item not found")
    _delete_or_archive_item(db, obj)
    db.commit()


@router.post("/items/bulk-delete")
def bulk_delete_items(
    payload: dict,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "inv_stock")),
):
    item_ids = payload.get("item_ids") or []
    deleted = 0
    for iid in item_ids:
        obj = db.get(InvItem, int(iid))
        if obj:
            _delete_or_archive_item(db, obj)
            deleted += 1
    db.commit()
    return {"deleted": deleted}


@router.post("/items/import", response_model=InvItemImportResult)
def import_items(
    payload: InvItemImportRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("import", "inv_stock")),
):
    errors: List[str] = []
    parsed: List[dict] = []

    def parse_num(value) -> float:
        if value is None or str(value).strip() == "":
            return 0.0
        return float(str(value).replace(",", "").strip())

    for idx, row in enumerate(payload.rows, start=1):
        item_id_val: Optional[int] = None
        if row.item_id is not None and str(row.item_id).strip() != "":
            try:
                item_id_val = int(float(str(row.item_id).strip()))
            except (ValueError, TypeError):
                errors.append(f"Row {idx}: Item ID must be a valid number")
                continue

        name = (row.name or "").strip()
        if not name:
            errors.append(f"Row {idx}: Product Name is required")
            continue
        category_val = (row.category or "").strip()
        if not category_val:
            errors.append(f"Row {idx}: Category is required")
            continue
        unit_val = (row.unit or "").strip()
        if not unit_val:
            errors.append(f"Row {idx}: Unit is required")
            continue
        raw_type = (row.item_type or "").strip().upper().replace(" ", "_").replace("-", "_")
        if not raw_type:
            errors.append(f"Row {idx}: Type (GOODS/SERVICE) is required")
            continue
        item_type = raw_type
        if item_type not in ("GOODS", "SERVICE"):
            errors.append(f"Row {idx}: Type must be GOODS or SERVICE")
            continue
        raw_tracking = (row.tracking_mode or "").strip().upper().replace(" ", "_").replace("-", "_")
        if not raw_tracking:
            errors.append(f"Row {idx}: Inventory Tracking (BY_QUANTITY/BY_SERIAL_NUMBER) is required")
            continue
        tracking_mode = raw_tracking
        if tracking_mode not in ("BY_QUANTITY", "BY_SERIAL_NUMBER"):
            errors.append(
                f"Row {idx}: Inventory Tracking must be BY_QUANTITY or BY_SERIAL_NUMBER"
            )
            continue
        if row.sales_price is None or str(row.sales_price).strip() == "":
            errors.append(f"Row {idx}: Sales Price is required")
            continue
        hsn_val = (row.hsn_sac_code or "").strip()
        if not hsn_val:
            errors.append(f"Row {idx}: HSN/SAC Code is required")
            continue
        try:
            sales_price = parse_num(row.sales_price)
            sales_tax_pct = parse_num(row.sales_tax_pct)
            purchase_price = parse_num(row.purchase_price)
            purchase_tax_pct = parse_num(row.purchase_tax_pct)
        except (ValueError, TypeError):
            errors.append(f"Row {idx}: Sales/Purchase price and tax must be numbers")
            continue

        target_qty: Optional[float] = None
        if row.current_stock_qty is not None and str(row.current_stock_qty).strip() != "":
            try:
                target_qty = float(str(row.current_stock_qty).replace(",", "").strip())
                if target_qty < 0:
                    errors.append(f"Row {idx}: Current Stock Qty cannot be negative")
                    continue
            except (ValueError, TypeError):
                errors.append(f"Row {idx}: Current Stock Qty must be a number")
                continue

        serials_list = [
            s.strip()
            for s in str(row.serial_numbers or "").replace("\n", ",").split(",")
            if s and s.strip()
        ]

        parsed.append(
            {
                "item_id": item_id_val,
                "name": name,
                "category": (row.category or "").strip(),
                "unit": (row.unit or "").strip(),
                "item_type": item_type,
                "tracking_mode": tracking_mode,
                "target_qty": target_qty,
                "serial_numbers": serials_list,
                "sales_price": sales_price,
                "sales_tax_pct": sales_tax_pct,
                "purchase_price": purchase_price,
                "purchase_tax_pct": purchase_tax_pct,
                "internal_reference": (row.internal_reference or "").strip() or None,
                "barcode": (row.barcode or "").strip() or None,
                "hsn_sac_code": (row.hsn_sac_code or "").strip() or None,
            }
        )

    if errors:
        raise HTTPException(status_code=400, detail=errors)

    # Resolve categories by name/code (case-insensitive); unknown -> None
    cat_by_key: dict[str, int] = {}
    for c in db.query(InvCategory).all():
        if c.name:
            cat_by_key[c.name.strip().lower()] = c.id
        if c.code:
            cat_by_key.setdefault(c.code.strip().lower(), c.id)

    unit_by_key: dict[str, int] = {}
    for u in db.query(InvUnit).all():
        if u.name:
            unit_by_key[u.name.strip().lower()] = u.id
        if u.code:
            unit_by_key.setdefault(u.code.strip().lower(), u.id)

    existing_barcodes = {
        b for (b,) in db.query(InvItem.barcode).filter(InvItem.barcode.isnot(None)).all()
    }

    created = 0
    updated = 0
    stock_adjusted = 0
    skipped = 0
    default_loc = (
        db.query(InvLocation)
        .filter(InvLocation.is_active.is_(True))
        .order_by(InvLocation.is_default.desc(), InvLocation.id.asc())
        .first()
    )
    try:
        from app.models.inventory import InvAdjustmentLine

        for p in parsed:
            category_id = cat_by_key.get(p["category"].lower()) if p["category"] else None
            unit_id = unit_by_key.get(p["unit"].lower()) if p["unit"] else None

            if p["item_id"] is not None:
                obj = db.get(InvItem, p["item_id"])
                if not obj:
                    raise ValueError(f"Item ID {p['item_id']} not found")
                obj.name = p["name"]
                if p["category"]:
                    obj.category_id = category_id
                if p["unit"]:
                    obj.unit_id = unit_id
                obj.item_type = p["item_type"]
                obj.tracking_mode = p["tracking_mode"]
                obj.sales_price = p["sales_price"]
                obj.sales_tax_pct = p["sales_tax_pct"]
                obj.purchase_price = p["purchase_price"]
                obj.purchase_tax_pct = p["purchase_tax_pct"]
                obj.internal_reference = p["internal_reference"]
                if p["barcode"] and p["barcode"] != obj.barcode and p["barcode"] not in existing_barcodes:
                    obj.barcode = p["barcode"]
                    existing_barcodes.add(p["barcode"])
                obj.hsn_sac_code = p["hsn_sac_code"]
                db.flush()
                updated += 1
            else:
                if p["barcode"] and p["barcode"] in existing_barcodes:
                    skipped += 1
                    continue
                obj = InvItem(
                    sku=generate_next_document_number(
                        db, "inventory_item", default_prefix="ITEM-", default_padding=4
                    ),
                    name=p["name"],
                    category_id=category_id,
                    unit_id=unit_id,
                    item_type=p["item_type"],
                    tracking_mode=p["tracking_mode"],
                    sales_price=p["sales_price"],
                    sales_tax_pct=p["sales_tax_pct"],
                    purchase_price=p["purchase_price"],
                    purchase_tax_pct=p["purchase_tax_pct"],
                    internal_reference=p["internal_reference"],
                    barcode=p["barcode"],
                    hsn_sac_code=p["hsn_sac_code"],
                )
                db.add(obj)
                db.flush()
                created += 1
                if p["barcode"]:
                    existing_barcodes.add(p["barcode"])

            # Optional stock update via audited Stock Adjustment
            target_qty = p["target_qty"]
            serials_in = p["serial_numbers"]
            if target_qty is not None or serials_in:
                if not default_loc:
                    raise ValueError("Configure an active Store and Location before updating stock via import.")
                if obj.tracking_mode == "BY_SERIAL_NUMBER":
                    in_stock_serials = {
                        s.serial_no
                        for s in db.query(InvSerial)
                        .filter(InvSerial.item_id == obj.id, InvSerial.status == InvSerialStatus.IN_STOCK)
                        .all()
                    }
                    if not serials_in:
                        if target_qty is not None and abs(target_qty - len(in_stock_serials)) > 1e-6:
                            raise ValueError(
                                f"Serial-tracked item '{obj.name}' requires Serial Numbers to update stock."
                            )
                    else:
                        new_serials = [sn for sn in serials_in if sn not in in_stock_serials]
                        if new_serials:
                            adj = InvAdjustment(
                                adj_number=generate_next_document_number(
                                    db, "stock_adjustment", default_prefix="AD-", default_padding=4
                                ),
                                adjustment_type=InvAdjustmentType.COUNT,
                                reason="Item Import Stock Update",
                                adj_date=date.today(),
                                status=InvDocStatus.APPROVED,
                                approved_by_id=user.id if user else None,
                                approved_at=_now(),
                            )
                            db.add(adj)
                            db.flush()
                            for sn in new_serials:
                                db.add(
                                    InvAdjustmentLine(
                                        adj_id=adj.id,
                                        item_id=obj.id,
                                        qty=1,
                                        serial_no=sn,
                                        unit_cost=float(obj.purchase_price or 0),
                                        store_id=default_loc.store_id,
                                        location_id=default_loc.id,
                                    )
                                )
                                inventory_service.apply_delta(
                                    db,
                                    item_id=obj.id,
                                    store_id=default_loc.store_id,
                                    location_id=default_loc.id,
                                    batch_no="",
                                    serial_no=sn,
                                    expiry_date=None,
                                    delta_qty=1,
                                    in_cost=float(obj.purchase_price or 0),
                                    move_type=InvMoveType.ADJUSTMENT_IN,
                                    document_no=adj.adj_number,
                                    source_doc_type="adjustment",
                                    source_doc_id=adj.id,
                                    created_by_id=user.id if user else None,
                                )
                            stock_adjusted += 1
                else:
                    bals = (
                        db.query(InvStockBalance)
                        .filter(InvStockBalance.item_id == obj.id)
                        .order_by(InvStockBalance.id.asc())
                        .all()
                    )
                    current_qty = sum(float(b.qty or 0) for b in bals)
                    delta = float(target_qty if target_qty is not None else current_qty) - current_qty
                    if abs(delta) > 1e-6:
                        adj = InvAdjustment(
                            adj_number=generate_next_document_number(
                                db, "stock_adjustment", default_prefix="AD-", default_padding=4
                            ),
                            adjustment_type=InvAdjustmentType.COUNT,
                            reason="Item Import Stock Update",
                            adj_date=date.today(),
                            status=InvDocStatus.APPROVED,
                            approved_by_id=user.id if user else None,
                            approved_at=_now(),
                        )
                        db.add(adj)
                        db.flush()
                        if delta > 0:
                            db.add(
                                InvAdjustmentLine(
                                    adj_id=adj.id,
                                    item_id=obj.id,
                                    qty=delta,
                                    unit_cost=float(obj.purchase_price or 0),
                                    store_id=default_loc.store_id,
                                    location_id=default_loc.id,
                                )
                            )
                            inventory_service.apply_delta(
                                db,
                                item_id=obj.id,
                                store_id=default_loc.store_id,
                                location_id=default_loc.id,
                                batch_no="",
                                serial_no="",
                                expiry_date=None,
                                delta_qty=delta,
                                in_cost=float(obj.purchase_price or 0),
                                move_type=InvMoveType.ADJUSTMENT_IN,
                                document_no=adj.adj_number,
                                source_doc_type="adjustment",
                                source_doc_id=adj.id,
                                created_by_id=user.id if user else None,
                            )
                        else:
                            rem = -delta
                            for b in bals:
                                if rem <= 1e-6:
                                    break
                                take = min(float(b.qty or 0), rem)
                                if take <= 1e-6:
                                    continue
                                db.add(
                                    InvAdjustmentLine(
                                        adj_id=adj.id,
                                        item_id=obj.id,
                                        qty=-take,
                                        unit_cost=float(b.avg_cost or 0),
                                        store_id=b.store_id,
                                        location_id=b.location_id,
                                    )
                                )
                                inventory_service.apply_delta(
                                    db,
                                    item_id=obj.id,
                                    store_id=b.store_id,
                                    location_id=b.location_id,
                                    batch_no=b.batch_no,
                                    serial_no=b.serial_no,
                                    expiry_date=b.expiry_date,
                                    delta_qty=-take,
                                    in_cost=None,
                                    move_type=InvMoveType.ADJUSTMENT_OUT,
                                    document_no=adj.adj_number,
                                    source_doc_type="adjustment",
                                    source_doc_id=adj.id,
                                    created_by_id=user.id if user else None,
                                )
                                rem -= take
                        stock_adjusted += 1
        db.commit()
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        raise HTTPException(status_code=400, detail=[f"Import failed: {exc}"])

    return InvItemImportResult(
        created=created,
        updated=updated,
        stock_adjusted=stock_adjusted,
        skipped=skipped,
        failed=0,
        errors=[],
    )


# ===========================================================================
# Stock balances & movement history
# ===========================================================================
@router.get("/stock/balances", response_model=List[InvStockBalanceOut])
def list_balances(
    item_id: Optional[int] = None,
    store_id: Optional[int] = None,
    low_only: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_stock")),
):
    q = db.query(InvStockBalance)
    if item_id is not None:
        q = q.filter(InvStockBalance.item_id == item_id)
    if store_id is not None:
        q = q.filter(InvStockBalance.store_id == store_id)
    rows = q.order_by(InvStockBalance.item_id.asc()).all()
    if low_only:
        by_item = inventory_service.available_qty_by_item(db)
        rows = [
            r
            for r in rows
            if r.item_id in by_item
            and r.qty > 0
        ]
    return rows


@router.get("/serials", response_model=List[InvSerialOut])
def list_serials(
    item_id: Optional[int] = None,
    store_id: Optional[int] = None,
    location_id: Optional[int] = None,
    status_filter: Optional[InvSerialStatus] = Query(None, alias="status"),
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_stock")),
):
    q = db.query(InvSerial)
    if item_id is not None:
        q = q.filter(InvSerial.item_id == item_id)
    if store_id is not None:
        q = q.filter(InvSerial.store_id == store_id)
    if location_id is not None:
        q = q.filter(InvSerial.location_id == location_id)
    if status_filter is not None:
        q = q.filter(InvSerial.status == status_filter)
    if search:
        q = q.filter(InvSerial.serial_no.ilike(f"%{search.strip()}%"))
    return q.order_by(InvSerial.id.desc()).limit(500).all()


@router.put("/serials/{serial_id}/bom-components", response_model=InvSerialOut)
def update_serial_bom_components(
    serial_id: int,
    payload: InvSerialBomComponentsUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_stock")),
):
    serial = db.get(InvSerial, serial_id)
    if not serial:
        raise HTTPException(status_code=404, detail="Serial record not found")
    if serial.status != InvSerialStatus.IN_STOCK:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot update BOM components for serial '{serial.serial_no}' with status {serial.status}.",
        )

    seen: set[tuple[str, str]] = set()
    cleaned: list[InvSerialBomComponent] = []
    for bs in payload.bom_components:
        sn_clean = (bs.serial_no or "").strip()
        if bs.is_serial_mandatory and not sn_clean:
            raise HTTPException(
                status_code=400,
                detail=f"Component serial number is required for '{bs.product_name}' ({bs.part_number}).",
            )
        if sn_clean:
            comp_key = (bs.part_number.strip().lower(), sn_clean.lower())
            if comp_key in seen:
                raise HTTPException(
                    status_code=400,
                    detail=f"Duplicate component serial '{sn_clean}' for '{bs.product_name}' ({bs.part_number}).",
                )
            seen.add(comp_key)

            existing = (
                db.query(InvSerialBomComponent, InvSerial)
                .join(InvSerial, InvSerialBomComponent.inv_serial_id == InvSerial.id)
                .filter(
                    InvSerialBomComponent.part_number == bs.part_number.strip(),
                    InvSerialBomComponent.serial_no == sn_clean,
                    InvSerial.id != serial.id,
                    InvSerial.status.in_(
                        [InvSerialStatus.IN_STOCK, InvSerialStatus.ISSUED_TO_JOB, InvSerialStatus.SOLD]
                    ),
                )
                .first()
            )
            if existing is not None:
                _, other_serial = existing
                raise HTTPException(
                    status_code=400,
                    detail=f"Component serial '{sn_clean}' for '{bs.product_name}' is already registered under '{other_serial.serial_no}'.",
                )

        cleaned.append(
            InvSerialBomComponent(
                inv_serial_id=serial.id,
                bom_id=bs.bom_id,
                bom_line_id=bs.bom_line_id,
                bom_code=bs.bom_code,
                bom_name=bs.bom_name,
                bom_version=bs.bom_version,
                part_number=bs.part_number.strip(),
                product_name=bs.product_name.strip(),
                uom=(bs.uom or "PCS").strip(),
                unit_index=bs.unit_index,
                serial_no=sn_clean or None,
                is_serial_mandatory=bool(bs.is_serial_mandatory),
            )
        )

    serial.bom_components.clear()
    db.flush()
    for row in cleaned:
        db.add(row)
    db.commit()
    db.refresh(serial)
    return serial


@router.post("/serials/parse-bom-pdf", response_model=InvBomPdfParseOut)
async def parse_bom_pdf(
    file: UploadFile = File(...),
    user: User = Depends(require_permission("edit", "inv_stock")),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a valid .pdf file.")
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Uploaded PDF file is empty.")
    try:
        header_ref, rows = _parse_traceability_pdf_bytes(pdf_bytes)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse PDF: {exc}")

    return InvBomPdfParseOut(
        reference=header_ref,
        items=[
            InvBomPdfItemOut(
                part_number=r["part_number"],
                product_name=r["product_name"],
                serial_no=r["serial_no"],
                qty=r["qty"],
            )
            for r in rows
        ],
    )


@router.get("/stock/moves", response_model=List[InvStockMoveOut])
def list_moves(
    item_id: Optional[int] = None,
    limit: int = Query(200, ge=1, le=1000),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_stock")),
):
    q = db.query(InvStockMove)
    if item_id is not None:
        q = q.filter(InvStockMove.item_id == item_id)
    return q.order_by(InvStockMove.id.desc()).limit(limit).all()


# ===========================================================================
# Transaction helpers
# ===========================================================================
def _get_doc(db, model, doc_id, not_found: str):
    obj = db.get(model, doc_id)
    if not obj:
        raise HTTPException(status_code=404, detail=not_found)
    return obj


def _assert_editable(obj):
    if obj.status != InvDocStatus.DRAFT:
        raise HTTPException(status_code=400, detail="Only draft documents can be edited")


def _submit(obj):
    if obj.status != InvDocStatus.DRAFT:
        raise HTTPException(status_code=400, detail="Only draft documents can be submitted")
    obj.status = InvDocStatus.PENDING_APPROVAL


def _cancel(obj):
    if obj.status not in (InvDocStatus.DRAFT, InvDocStatus.PENDING_APPROVAL):
        raise HTTPException(status_code=400, detail="Only draft/pending documents can be cancelled")
    obj.status = InvDocStatus.CANCELLED


# ---------------------------------------------------------------------------
# Purchase helpers (totals, validation, value-based approval)
# ---------------------------------------------------------------------------
def _tax_rate_map(db: Session) -> dict[int, float]:
    return {t.id: float(t.rate) for t in db.query(InvTaxRate).all()}


def _validate_purchase_header(
    db: Session,
    supplier_id: Optional[int],
    ship_to_location_id: Optional[int],
    supplier_required: bool = False,
) -> None:
    if supplier_required and supplier_id is None:
        raise HTTPException(status_code=400, detail="Supplier is required")
    if supplier_id is not None and not db.get(InvSupplier, supplier_id):
        raise HTTPException(status_code=400, detail="Invalid supplier_id")
    if ship_to_location_id is not None and not db.get(InvLocation, ship_to_location_id):
        raise HTTPException(status_code=400, detail="Invalid ship_to_location_id")


def _validate_purchase_lines(db: Session, lines) -> None:
    for ln in lines:
        item_id = ln["item_id"] if isinstance(ln, dict) else ln.item_id
        unit_id = ln.get("unit_id") if isinstance(ln, dict) else ln.unit_id
        tax_rate_id = ln.get("tax_rate_id") if isinstance(ln, dict) else ln.tax_rate_id
        if not db.get(InvItem, item_id):
            raise HTTPException(status_code=400, detail=f"Invalid item_id: {item_id}")
        if unit_id is not None and not db.get(InvUnit, unit_id):
            raise HTTPException(status_code=400, detail=f"Invalid unit_id: {unit_id}")
        if tax_rate_id is not None and not db.get(InvTaxRate, tax_rate_id):
            raise HTTPException(status_code=400, detail=f"Invalid tax_rate_id: {tax_rate_id}")


def _compute_line_amounts(qty: float, unit_price: float, tax_rate_id: Optional[int], tax_map: dict[int, float]):
    tax_pct = float(tax_map.get(tax_rate_id, 0.0)) if tax_rate_id else 0.0
    subtotal = round(float(qty) * float(unit_price), 2)
    tax_amount = round(subtotal * (tax_pct / 100.0), 2)
    total_amount = round(subtotal + tax_amount, 2)
    return tax_pct, subtotal, tax_amount, total_amount


def _serialize_pr(obj: InvPurchaseRequest, tax_map: dict[int, float]) -> InvPurchaseRequestOut:
    out_lines = []
    untaxed = 0.0
    tax_tot = 0.0
    for ln in obj.lines:
        tax_pct, sub, tax_amt, tot = _compute_line_amounts(ln.qty, float(ln.est_unit_price), ln.tax_rate_id, tax_map)
        untaxed += sub
        tax_tot += tax_amt
        out_lines.append(
            InvPurchaseRequestLineOut(
                id=ln.id,
                item_id=ln.item_id,
                qty=ln.qty,
                unit_id=ln.unit_id,
                est_unit_price=float(ln.est_unit_price),
                tax_rate_id=ln.tax_rate_id,
                tax_pct=tax_pct,
                subtotal=sub,
                tax_amount=tax_amt,
                total_amount=tot,
            )
        )
    untaxed = round(untaxed, 2)
    tax_tot = round(tax_tot, 2)
    return InvPurchaseRequestOut(
        id=obj.id,
        pr_number=obj.pr_number,
        supplier_id=obj.supplier_id,
        ship_to_location_id=obj.ship_to_location_id,
        vendor_reference=obj.vendor_reference,
        request_date=obj.request_date,
        expected_date=obj.expected_date,
        status=obj.status,
        requested_by_id=obj.requested_by_id,
        approved_by_id=obj.approved_by_id,
        approved_at=obj.approved_at,
        notes=obj.notes,
        created_at=obj.created_at,
        updated_at=obj.updated_at,
        untaxed_amount=untaxed,
        tax_amount=tax_tot,
        total_amount=round(untaxed + tax_tot, 2),
        lines=out_lines,
    )


def _serialize_po(obj: InvPurchaseOrder, tax_map: dict[int, float]) -> InvPurchaseOrderOut:
    out_lines = []
    untaxed = 0.0
    tax_tot = 0.0
    for ln in obj.lines:
        tax_pct, sub, tax_amt, tot = _compute_line_amounts(ln.qty, float(ln.unit_price), ln.tax_rate_id, tax_map)
        untaxed += sub
        tax_tot += tax_amt
        out_lines.append(
            InvPurchaseOrderLineOut(
                id=ln.id,
                item_id=ln.item_id,
                qty=ln.qty,
                unit_id=ln.unit_id,
                unit_price=float(ln.unit_price),
                tax_rate_id=ln.tax_rate_id,
                received_qty=ln.received_qty,
                tax_pct=tax_pct,
                subtotal=sub,
                tax_amount=tax_amt,
                total_amount=tot,
            )
        )
    untaxed = round(untaxed, 2)
    tax_tot = round(tax_tot, 2)
    return InvPurchaseOrderOut(
        id=obj.id,
        po_number=obj.po_number,
        supplier_id=obj.supplier_id,
        ship_to_location_id=obj.ship_to_location_id,
        vendor_reference=obj.vendor_reference,
        order_date=obj.order_date,
        status=obj.status,
        expected_date=obj.expected_date,
        requested_by_id=obj.requested_by_id,
        approved_by_id=obj.approved_by_id,
        approved_at=obj.approved_at,
        notes=obj.notes,
        created_at=obj.created_at,
        updated_at=obj.updated_at,
        untaxed_amount=untaxed,
        tax_amount=tax_tot,
        total_amount=round(untaxed + tax_tot, 2),
        lines=out_lines,
    )


def _find_matching_approval_rule(db: Session, doc_type: str, total_amount: float) -> Optional[InvApprovalRule]:
    rules = (
        db.query(InvApprovalRule)
        .filter(InvApprovalRule.doc_type == doc_type, InvApprovalRule.is_active == True)
        .order_by(InvApprovalRule.min_amount.asc())
        .all()
    )
    for r in rules:
        min_a = float(r.min_amount)
        max_a = float(r.max_amount) if r.max_amount is not None else None
        if total_amount >= min_a and (max_a is None or total_amount <= max_a):
            return r
    return None


def _apply_submit_approval(db: Session, user: User, obj, doc_type: str, total_amount: float) -> None:
    _submit(obj)
    rule = _find_matching_approval_rule(db, doc_type, total_amount)
    if rule and rule.auto_approve:
        obj.status = InvDocStatus.APPROVED
        obj.approved_by_id = user.id
        obj.approved_at = _now()


def _assert_can_approve(db: Session, user: User, doc_type: str, total_amount: float) -> None:
    rule = _find_matching_approval_rule(db, doc_type, total_amount)
    if not rule or rule.approver_role_id is None:
        return
    from app.services.rbac_service import get_user_active_roles
    from app.models.rbac import Role

    roles = get_user_active_roles(db, user)
    role_ids = {r.id for r in roles}
    role_codes = {r.code.lower() for r in roles}
    if "admin" in role_codes or "superadmin" in role_codes:
        return
    if rule.approver_role_id not in role_ids:
        req_role = db.get(Role, rule.approver_role_id)
        role_name = req_role.name if req_role else f"Role #{rule.approver_role_id}"
        raise HTTPException(
            status_code=403,
            detail=f"Amount {total_amount:.2f} requires approval by role: {role_name}",
        )


# ---------------------------------------------------------------------------
# Purchase requests
# ---------------------------------------------------------------------------
@router.get("/purchase-requests", response_model=List[InvPurchaseRequestOut])
def list_prs(
    status_filter: Optional[InvDocStatus] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_transactions")),
):
    q = db.query(InvPurchaseRequest)
    if status_filter is not None:
        q = q.filter(InvPurchaseRequest.status == status_filter)
    tax_map = _tax_rate_map(db)
    return [_serialize_pr(pr, tax_map) for pr in q.order_by(InvPurchaseRequest.id.desc()).all()]


@router.post("/purchase-requests", response_model=InvPurchaseRequestOut, status_code=201)
def create_pr(
    payload: InvPurchaseRequestCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    from app.models.inventory import InvPurchaseRequestLine

    _validate_purchase_header(db, payload.supplier_id, payload.ship_to_location_id, supplier_required=False)
    _validate_purchase_lines(db, payload.lines)
    number = generate_next_document_number(
        db, "purchase_request", default_prefix="PR-", default_padding=4
    )
    obj = InvPurchaseRequest(
        pr_number=number,
        supplier_id=payload.supplier_id,
        ship_to_location_id=payload.ship_to_location_id,
        vendor_reference=payload.vendor_reference,
        request_date=payload.request_date or date.today(),
        expected_date=payload.expected_date,
        notes=payload.notes,
        status=InvDocStatus.DRAFT,
        requested_by_id=user.id,
    )
    db.add(obj)
    db.flush()
    for ln in payload.lines:
        db.add(InvPurchaseRequestLine(pr_id=obj.id, **ln.model_dump()))
    db.commit()
    db.refresh(obj)
    return _serialize_pr(obj, _tax_rate_map(db))


@router.patch("/purchase-requests/{pr_id}", response_model=InvPurchaseRequestOut)
def update_pr(
    pr_id: int,
    payload: InvPurchaseRequestUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    from app.models.inventory import InvPurchaseRequestLine

    obj = _get_doc(db, InvPurchaseRequest, pr_id, "Purchase request not found")
    _assert_editable(obj)
    data = payload.model_dump(exclude_unset=True)
    lines = data.pop("lines", None)
    _validate_purchase_header(
        db,
        data.get("supplier_id", obj.supplier_id),
        data.get("ship_to_location_id", obj.ship_to_location_id),
        supplier_required=False,
    )
    for k, v in data.items():
        setattr(obj, k, v)
    if lines is not None:
        _validate_purchase_lines(db, lines)
        obj.lines.clear()
        db.flush()
        for ln in lines:
            db.add(InvPurchaseRequestLine(pr_id=obj.id, **ln))
    db.commit()
    db.refresh(obj)
    return _serialize_pr(obj, _tax_rate_map(db))


@router.post("/purchase-requests/{pr_id}/submit", response_model=InvPurchaseRequestOut)
def submit_pr(
    pr_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvPurchaseRequest, pr_id, "Purchase request not found")
    tax_map = _tax_rate_map(db)
    serialized = _serialize_pr(obj, tax_map)
    _apply_submit_approval(db, user, obj, "PR", serialized.total_amount)
    db.commit()
    db.refresh(obj)
    return _serialize_pr(obj, tax_map)


@router.post("/purchase-requests/{pr_id}/approve", response_model=InvPurchaseRequestOut)
def approve_pr(
    pr_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("approve", "inv_transactions")),
):
    obj = _get_doc(db, InvPurchaseRequest, pr_id, "Purchase request not found")
    if obj.status not in (InvDocStatus.DRAFT, InvDocStatus.PENDING_APPROVAL):
        raise HTTPException(status_code=400, detail="Document already processed")
    tax_map = _tax_rate_map(db)
    serialized = _serialize_pr(obj, tax_map)
    _assert_can_approve(db, user, "PR", serialized.total_amount)
    obj.status = InvDocStatus.APPROVED
    obj.approved_by_id = user.id
    obj.approved_at = _now()
    db.commit()
    db.refresh(obj)
    return _serialize_pr(obj, tax_map)


@router.post("/purchase-requests/{pr_id}/cancel", response_model=InvPurchaseRequestOut)
def cancel_pr(
    pr_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvPurchaseRequest, pr_id, "Purchase request not found")
    _cancel(obj)
    db.commit()
    db.refresh(obj)
    return _serialize_pr(obj, _tax_rate_map(db))


@router.post("/purchase-requests/{pr_id}/create-po", response_model=InvPurchaseOrderOut, status_code=201)
def create_po_from_pr(
    pr_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    from app.models.inventory import InvPurchaseOrderLine

    pr = _get_doc(db, InvPurchaseRequest, pr_id, "Purchase request not found")
    if pr.status != InvDocStatus.APPROVED:
        raise HTTPException(status_code=400, detail="Only approved purchase requests can be converted to PO")
    if not pr.supplier_id:
        raise HTTPException(status_code=400, detail="Purchase request must have a supplier to create a PO")

    number = generate_next_document_number(
        db, "purchase_order", default_prefix="PO-", default_padding=4
    )
    po = InvPurchaseOrder(
        po_number=number,
        supplier_id=pr.supplier_id,
        ship_to_location_id=pr.ship_to_location_id,
        vendor_reference=pr.vendor_reference,
        order_date=date.today(),
        expected_date=pr.expected_date,
        notes=pr.notes,
        status=InvDocStatus.DRAFT,
        requested_by_id=user.id,
    )
    db.add(po)
    db.flush()
    for ln in pr.lines:
        db.add(
            InvPurchaseOrderLine(
                po_id=po.id,
                item_id=ln.item_id,
                qty=ln.qty,
                unit_id=ln.unit_id,
                unit_price=ln.est_unit_price,
                tax_rate_id=ln.tax_rate_id,
            )
        )
    db.commit()
    db.refresh(po)
    return _serialize_po(po, _tax_rate_map(db))


# ---------------------------------------------------------------------------
# Purchase orders
# ---------------------------------------------------------------------------
@router.get("/purchase-orders", response_model=List[InvPurchaseOrderOut])
def list_pos(
    status_filter: Optional[InvDocStatus] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_transactions")),
):
    q = db.query(InvPurchaseOrder)
    if status_filter is not None:
        q = q.filter(InvPurchaseOrder.status == status_filter)
    tax_map = _tax_rate_map(db)
    return [_serialize_po(po, tax_map) for po in q.order_by(InvPurchaseOrder.id.desc()).all()]


@router.post("/purchase-orders", response_model=InvPurchaseOrderOut, status_code=201)
def create_po(
    payload: InvPurchaseOrderCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    from app.models.inventory import InvPurchaseOrderLine

    _validate_purchase_header(db, payload.supplier_id, payload.ship_to_location_id, supplier_required=True)
    _validate_purchase_lines(db, payload.lines)
    number = generate_next_document_number(
        db, "purchase_order", default_prefix="PO-", default_padding=4
    )
    obj = InvPurchaseOrder(
        po_number=number,
        supplier_id=payload.supplier_id,
        ship_to_location_id=payload.ship_to_location_id,
        vendor_reference=payload.vendor_reference,
        order_date=payload.order_date or date.today(),
        expected_date=payload.expected_date,
        notes=payload.notes,
        status=InvDocStatus.DRAFT,
        requested_by_id=user.id,
    )
    db.add(obj)
    db.flush()
    for ln in payload.lines:
        db.add(InvPurchaseOrderLine(po_id=obj.id, **ln.model_dump()))
    db.commit()
    db.refresh(obj)
    return _serialize_po(obj, _tax_rate_map(db))


@router.patch("/purchase-orders/{po_id}", response_model=InvPurchaseOrderOut)
def update_po(
    po_id: int,
    payload: InvPurchaseOrderUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    from app.models.inventory import InvPurchaseOrderLine

    obj = _get_doc(db, InvPurchaseOrder, po_id, "Purchase order not found")
    _assert_editable(obj)
    data = payload.model_dump(exclude_unset=True)
    lines = data.pop("lines", None)
    _validate_purchase_header(
        db,
        data.get("supplier_id", obj.supplier_id),
        data.get("ship_to_location_id", obj.ship_to_location_id),
        supplier_required=True,
    )
    for k, v in data.items():
        setattr(obj, k, v)
    if lines is not None:
        _validate_purchase_lines(db, lines)
        obj.lines.clear()
        db.flush()
        for ln in lines:
            db.add(InvPurchaseOrderLine(po_id=obj.id, **ln))
    db.commit()
    db.refresh(obj)
    return _serialize_po(obj, _tax_rate_map(db))


@router.post("/purchase-orders/{po_id}/submit", response_model=InvPurchaseOrderOut)
def submit_po(
    po_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvPurchaseOrder, po_id, "Purchase order not found")
    tax_map = _tax_rate_map(db)
    serialized = _serialize_po(obj, tax_map)
    _apply_submit_approval(db, user, obj, "PO", serialized.total_amount)
    db.commit()
    db.refresh(obj)
    return _serialize_po(obj, tax_map)


@router.post("/purchase-orders/{po_id}/approve", response_model=InvPurchaseOrderOut)
def approve_po(
    po_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("approve", "inv_transactions")),
):
    obj = _get_doc(db, InvPurchaseOrder, po_id, "Purchase order not found")
    if obj.status not in (InvDocStatus.DRAFT, InvDocStatus.PENDING_APPROVAL):
        raise HTTPException(status_code=400, detail="Document already processed")
    tax_map = _tax_rate_map(db)
    serialized = _serialize_po(obj, tax_map)
    _assert_can_approve(db, user, "PO", serialized.total_amount)
    obj.status = InvDocStatus.APPROVED
    obj.approved_by_id = user.id
    obj.approved_at = _now()
    db.commit()
    db.refresh(obj)
    return _serialize_po(obj, tax_map)


@router.post("/purchase-orders/{po_id}/cancel", response_model=InvPurchaseOrderOut)
def cancel_po(
    po_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvPurchaseOrder, po_id, "Purchase order not found")
    _cancel(obj)
    db.commit()
    db.refresh(obj)
    return _serialize_po(obj, _tax_rate_map(db))


# ---------------------------------------------------------------------------
# Goods receipts
# ---------------------------------------------------------------------------
@router.get("/goods-receipts", response_model=List[InvGoodsReceiptOut])
def list_grs(
    status_filter: Optional[InvDocStatus] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_transactions")),
):
    q = db.query(InvGoodsReceipt)
    if status_filter is not None:
        q = q.filter(InvGoodsReceipt.status == status_filter)
    return q.order_by(InvGoodsReceipt.id.desc()).all()


def _assert_default_receiving_location(db: Session, lines) -> None:
    default_loc = db.query(InvLocation).filter(InvLocation.is_default.is_(True)).first()
    if not default_loc:
        raise HTTPException(
            status_code=400,
            detail="No default receiving location is configured. Please mark a location as Default in Inventory Configuration.",
        )
    for ln in lines:
        loc_id = ln.location_id if hasattr(ln, "location_id") else ln.get("location_id")
        store_id = ln.store_id if hasattr(ln, "store_id") else ln.get("store_id")
        if loc_id != default_loc.id or store_id != default_loc.store_id:
            raise HTTPException(
                status_code=400,
                detail=f"Stock can only be received into the default receiving location ({default_loc.name}).",
            )


def _validate_serial_lines(db: Session, lines) -> None:
    seen: set[tuple[int, str]] = set()
    for ln in lines:
        item = db.get(InvItem, ln.item_id)
        if not item or item.tracking_mode != "BY_SERIAL_NUMBER":
            continue
        sn = (ln.serial_no or "").strip()
        if not sn:
            raise HTTPException(
                status_code=400,
                detail=f"Serial number is required for serial-tracked item '{item.name}'.",
            )
        if abs(abs(float(ln.qty or 0)) - 1.0) > 1e-6:
            raise HTTPException(
                status_code=400,
                detail=f"Serial-tracked item '{item.name}' must have Qty = 1 per serial number.",
            )
        key = (item.id, sn)
        if key in seen:
            raise HTTPException(
                status_code=400,
                detail=f"Duplicate serial number '{sn}' for '{item.name}' in the same document.",
            )
        seen.add(key)


def _validate_gr_bom_serials(
    db: Session,
    lines,
    *,
    use_live_bom_when_empty: bool = True,
) -> list[list[InvBomSerialIn]]:
    """Validate BOM component serials per GRN line and build immutable snapshots.

    When a line already carries snapshot `bom_serials` (e.g. editing/approving a
    historical GRN), validation runs against the line's own snapshot so future
    BOM edits never break existing entries.
    """
    seen_comp_serials: set[tuple[str, str]] = set()
    normalized_per_line: list[list[InvBomSerialIn]] = []

    for ln in lines:
        item = db.get(InvItem, ln.item_id)
        item_label = item.name if item else f"Item #{ln.item_id}"
        submitted = list(getattr(ln, "bom_serials", None) or [])
        parent_sn = (getattr(ln, "serial_no", "") or "").strip()

        if submitted:
            bom = db.get(KitBomTemplate, submitted[0].bom_id) if submitted[0].bom_id else None
            enriched: list[InvBomSerialIn] = []
            for bs in submitted:
                sn_clean = (bs.serial_no or "").strip()
                if bs.is_serial_mandatory and not sn_clean:
                    raise HTTPException(
                        status_code=400,
                        detail=f"BOM component serial number is required for '{bs.product_name}' ({bs.part_number}) on '{item_label}'.",
                    )
                enriched.append(
                    InvBomSerialIn(
                        bom_id=bs.bom_id,
                        bom_line_id=bs.bom_line_id,
                        bom_code=bs.bom_code or (bom.bom_code if bom else None),
                        bom_name=bs.bom_name or (bom.name if bom else None),
                        bom_version=bs.bom_version or (bom.version if bom else None),
                        part_number=bs.part_number.strip(),
                        product_name=bs.product_name.strip(),
                        uom=(bs.uom or "PCS").strip(),
                        unit_index=bs.unit_index,
                        serial_no=sn_clean or None,
                        is_serial_mandatory=bool(bs.is_serial_mandatory),
                    )
                )
        else:
            enriched = []
            live_bom = _get_active_bom_for_item(db, ln.item_id) if use_live_bom_when_empty else None
            if live_bom:
                slots = _expand_bom_slots(live_bom)
                if any(s.is_serial_mandatory for s in slots):
                    missing = next(s for s in slots if s.is_serial_mandatory)
                    raise HTTPException(
                        status_code=400,
                        detail=f"BOM component serial number is required for '{missing.product_name}' ({missing.part_number}) on '{item_label}'.",
                    )
                enriched = [
                    InvBomSerialIn(
                        bom_id=s.bom_id,
                        bom_line_id=s.bom_line_id,
                        bom_code=s.bom_code,
                        bom_name=s.bom_name,
                        bom_version=s.bom_version,
                        part_number=s.part_number,
                        product_name=s.product_name,
                        uom=s.uom,
                        unit_index=s.unit_index,
                        serial_no=None,
                        is_serial_mandatory=s.is_serial_mandatory,
                    )
                    for s in slots
                ]

        for bs in enriched:
            if not bs.serial_no:
                continue
            comp_key = (bs.part_number.lower(), bs.serial_no.lower())
            if comp_key in seen_comp_serials:
                raise HTTPException(
                    status_code=400,
                    detail=f"Duplicate component serial '{bs.serial_no}' for '{bs.product_name}' ({bs.part_number}) in the same Goods Receipt.",
                )
            seen_comp_serials.add(comp_key)

            existing = (
                db.query(InvSerialBomComponent, InvSerial)
                .join(InvSerial, InvSerialBomComponent.inv_serial_id == InvSerial.id)
                .filter(
                    InvSerialBomComponent.part_number == bs.part_number,
                    InvSerialBomComponent.serial_no == bs.serial_no,
                    InvSerial.status.in_(
                        [InvSerialStatus.IN_STOCK, InvSerialStatus.ISSUED_TO_JOB, InvSerialStatus.SOLD]
                    ),
                )
                .first()
            )
            if existing is not None:
                _, existing_serial = existing
                if not (existing_serial.item_id == ln.item_id and existing_serial.serial_no == parent_sn):
                    raise HTTPException(
                        status_code=400,
                        detail=f"Component serial '{bs.serial_no}' for '{bs.product_name}' is already registered under '{existing_serial.serial_no}'.",
                    )

        normalized_per_line.append(enriched)
    return normalized_per_line


@router.post("/goods-receipts", response_model=InvGoodsReceiptOut, status_code=201)
def create_gr(
    payload: InvGoodsReceiptCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    _validate_serial_lines(db, payload.lines)
    _assert_default_receiving_location(db, payload.lines)
    normalized_bom = _validate_gr_bom_serials(db, payload.lines, use_live_bom_when_empty=True)

    number = generate_next_document_number(
        db, "goods_receipt", default_prefix="GR-", default_padding=4
    )
    obj = InvGoodsReceipt(
        gr_number=number,
        po_id=payload.po_id,
        supplier_id=payload.supplier_id,
        receipt_date=payload.receipt_date,
        notes=payload.notes,
        status=InvDocStatus.DRAFT,
        received_by_id=user.id,
    )
    db.add(obj)
    db.flush()
    for idx, ln in enumerate(payload.lines):
        line_data = ln.model_dump(exclude={"bom_serials"})
        gr_line = InvGoodsReceiptLine(gr_id=obj.id, **line_data)
        for bs in normalized_bom[idx]:
            gr_line.bom_serials.append(InvGoodsReceiptLineBomSerial(**bs.model_dump()))
        db.add(gr_line)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/goods-receipts/{gr_id}", response_model=InvGoodsReceiptOut)
def update_gr(
    gr_id: int,
    payload: InvGoodsReceiptUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    raise HTTPException(
        status_code=400,
        detail="Goods Receipts cannot be edited once created.",
    )


@router.post("/goods-receipts/{gr_id}/submit", response_model=InvGoodsReceiptOut)
def submit_gr(
    gr_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvGoodsReceipt, gr_id, "Goods receipt not found")
    _submit(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/goods-receipts/{gr_id}/approve", response_model=InvGoodsReceiptOut)
def approve_gr(
    gr_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("approve", "inv_transactions")),
):
    obj = _get_doc(db, InvGoodsReceipt, gr_id, "Goods receipt not found")
    if obj.status == InvDocStatus.APPROVED:
        raise HTTPException(status_code=400, detail="Document already approved")
    if obj.status == InvDocStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cancelled document cannot be approved")
    _assert_default_receiving_location(db, obj.lines)
    _validate_gr_bom_serials(db, obj.lines, use_live_bom_when_empty=True)
    try:
        inventory_service.post_goods_receipt(db, obj, user.id)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    obj.status = InvDocStatus.APPROVED
    obj.approved_by_id = user.id
    obj.approved_at = _now()
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/goods-receipts/{gr_id}/cancel", response_model=InvGoodsReceiptOut)
def cancel_gr(
    gr_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvGoodsReceipt, gr_id, "Goods receipt not found")
    _cancel(obj)
    db.commit()
    db.refresh(obj)
    return obj


# ---------------------------------------------------------------------------
# Issues (parts issued to a service job)
# ---------------------------------------------------------------------------
@router.get("/issues", response_model=List[InvIssueOut])
def list_issues(
    status_filter: Optional[InvDocStatus] = None,
    complaint_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_transactions")),
):
    q = db.query(InvIssue)
    if status_filter is not None:
        q = q.filter(InvIssue.status == status_filter)
    if complaint_id is not None:
        q = q.filter(InvIssue.complaint_id == complaint_id)
    issues = q.order_by(InvIssue.id.desc()).all()

    complaint_ids = {i.complaint_id for i in issues if i.complaint_id}
    sales_ids = {i.sales_quotation_id for i in issues if i.sales_quotation_id}
    user_ids = {i.issued_by_id for i in issues if i.issued_by_id} | {
        i.approved_by_id for i in issues if i.approved_by_id
    }

    comp_map = {}
    if complaint_ids:
        for cid, cno in db.query(VSComplaint.id, VSComplaint.complaint_no).filter(VSComplaint.id.in_(complaint_ids)).all():
            comp_map[cid] = cno

    sales_map = {}
    if sales_ids:
        from app.models.sales import SalesQuotation

        for sid, ono, qno in (
            db.query(SalesQuotation.id, SalesQuotation.order_no, SalesQuotation.quote_no)
            .filter(SalesQuotation.id.in_(sales_ids))
            .all()
        ):
            sales_map[sid] = ono or qno

    user_map = {}
    if user_ids:
        for uid, full_name, email in db.query(User.id, User.full_name, User.email).filter(User.id.in_(user_ids)).all():
            user_map[uid] = full_name or email

    out = []
    for iss in issues:
        item = InvIssueOut.model_validate(iss)
        if iss.complaint_id:
            item.work_order_number = comp_map.get(iss.complaint_id)
        if iss.sales_quotation_id:
            item.sales_order_number = sales_map.get(iss.sales_quotation_id)
        if iss.issued_by_id:
            item.raised_by_name = user_map.get(iss.issued_by_id)
        if iss.approved_by_id:
            item.issued_by_name = user_map.get(iss.approved_by_id)
        out.append(item)
    return out


def _default_issue_store_location(db: Session) -> tuple[int, int]:
    default_loc = db.query(InvLocation).filter(InvLocation.is_default.is_(True)).first()
    if not default_loc:
        raise HTTPException(
            status_code=400,
            detail="No default location is configured. Please mark a location as Default in Inventory Configuration.",
        )
    return default_loc.store_id, default_loc.id


def _issue_line_data(db: Session, ln, default_store_id: int, default_location_id: int) -> dict:
    data = ln.model_dump() if hasattr(ln, "model_dump") else dict(ln)
    item = db.get(InvItem, data["item_id"])
    if not item:
        raise HTTPException(status_code=400, detail=f"Invalid item_id: {data['item_id']}")
    if not item.is_active:
        active_match = (
            db.query(InvItem)
            .filter(InvItem.is_active.is_(True), InvItem.name.ilike(item.name))
            .order_by(InvItem.id.desc())
            .first()
        )
        if not active_match:
            raise HTTPException(
                status_code=400,
                detail=f"Item '{item.name}' ({item.sku}) is inactive and has no active replacement.",
            )
        data["item_id"] = active_match.id
    if data.get("store_id") is None:
        data["store_id"] = default_store_id
    if data.get("location_id") is None:
        data["location_id"] = default_location_id
    return data


@router.post("/issues", response_model=InvIssueOut, status_code=201)
def create_issue(
    payload: InvIssueCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    from app.models.inventory import InvIssueLine

    complaint = db.get(VSComplaint, payload.complaint_id)
    if not complaint:
        raise HTTPException(status_code=400, detail="Service job (complaint) not found")
    default_store_id, default_location_id = _default_issue_store_location(db)
    number = generate_next_document_number(
        db, "stock_issue", default_prefix="IS-", default_padding=4
    )
    vehicle_id = payload.vehicle_id or complaint.vehicle_id
    obj = InvIssue(
        issue_number=number,
        complaint_id=payload.complaint_id,
        vehicle_id=vehicle_id,
        issue_date=payload.issue_date,
        notes=payload.notes,
        status=InvDocStatus.DRAFT,
        issued_by_id=user.id,
    )
    db.add(obj)
    db.flush()
    line_data = [_issue_line_data(db, ln, default_store_id, default_location_id) for ln in payload.lines]
    _assert_default_receiving_location(db, line_data)
    for data in line_data:
        db.add(InvIssueLine(issue_id=obj.id, **data))
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/issues/{issue_id}", response_model=InvIssueOut)
def update_issue(
    issue_id: int,
    payload: InvIssueUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    from app.models.inventory import InvIssueLine

    obj = _get_doc(db, InvIssue, issue_id, "Issue not found")
    _assert_editable(obj)
    data = payload.model_dump(exclude_unset=True)
    lines = data.pop("lines", None)
    for k, v in data.items():
        setattr(obj, k, v)
    if lines is not None:
        default_store_id, default_location_id = _default_issue_store_location(db)
        line_data = [_issue_line_data(db, ln, default_store_id, default_location_id) for ln in lines]
        _assert_default_receiving_location(db, line_data)
        obj.lines.clear()
        db.flush()
        for data in line_data:
            db.add(InvIssueLine(issue_id=obj.id, **data))
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/issues/{issue_id}/submit", response_model=InvIssueOut)
def submit_issue(
    issue_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvIssue, issue_id, "Issue not found")
    _submit(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/issues/{issue_id}/approve", response_model=InvIssueOut)
def approve_issue(
    issue_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("approve", "inv_transactions")),
):
    obj = _get_doc(db, InvIssue, issue_id, "Issue not found")
    if obj.status == InvDocStatus.APPROVED:
        raise HTTPException(status_code=400, detail="Document already approved")
    if obj.status == InvDocStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cancelled document cannot be approved")
    _assert_default_receiving_location(db, obj.lines)
    try:
        inventory_service.post_issue(db, obj, user.id)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    obj.status = InvDocStatus.APPROVED
    obj.approved_by_id = user.id
    obj.approved_at = _now()
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/issues/{issue_id}/cancel", response_model=InvIssueOut)
def cancel_issue(
    issue_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvIssue, issue_id, "Issue not found")
    _cancel(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/issues/{issue_id}/mark-done", response_model=InvIssueOut)
def mark_done_issue(
    issue_id: int,
    payload: InvIssueMarkDoneRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("approve", "inv_transactions")),
):
    obj = _get_doc(db, InvIssue, issue_id, "Issue not found")
    if obj.status == InvDocStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cancelled document cannot be marked done")
    if obj.status == InvDocStatus.APPROVED:
        raise HTTPException(status_code=400, detail="Document already approved")
    if not any(not ln.is_done for ln in obj.lines):
        raise HTTPException(status_code=400, detail="No pending lines to mark done")
    try:
        inventory_service.post_issue_lines(
            db,
            obj,
            user.id,
            line_ids=payload.line_ids,
            store_id=payload.store_id,
            location_id=payload.location_id,
            serial_numbers=payload.serial_numbers,
        )
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    db.commit()
    db.refresh(obj)
    return obj


# ---------------------------------------------------------------------------
# Returns
# ---------------------------------------------------------------------------
@router.get("/returns", response_model=List[InvReturnOut])
def list_returns(
    status_filter: Optional[InvDocStatus] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_transactions")),
):
    q = db.query(InvReturn)
    if status_filter is not None:
        q = q.filter(InvReturn.status == status_filter)
    return q.order_by(InvReturn.id.desc()).all()


@router.post("/returns", response_model=InvReturnOut, status_code=201)
def create_return(
    payload: InvReturnCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    from app.models.inventory import InvReturnLine

    _validate_serial_lines(db, payload.lines)

    number = generate_next_document_number(
        db, "stock_return", default_prefix="RT-", default_padding=4
    )
    obj = InvReturn(
        return_number=number,
        return_type=payload.return_type,
        complaint_id=payload.complaint_id,
        supplier_id=payload.supplier_id,
        return_date=payload.return_date,
        notes=payload.notes,
        status=InvDocStatus.DRAFT,
    )
    db.add(obj)
    db.flush()
    for ln in payload.lines:
        db.add(InvReturnLine(return_id=obj.id, **ln.model_dump()))
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/returns/{return_id}", response_model=InvReturnOut)
def update_return(
    return_id: int,
    payload: InvReturnUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    from app.models.inventory import InvReturnLine

    _validate_serial_lines(db, payload.lines)

    obj = _get_doc(db, InvReturn, return_id, "Return not found")
    _assert_editable(obj)
    data = payload.model_dump(exclude_unset=True)
    lines = data.pop("lines", None)
    for k, v in data.items():
        setattr(obj, k, v)
    if lines is not None:
        _assert_default_receiving_location(db, lines)
        obj.lines.clear()
        db.flush()
        for ln in lines:
            db.add(InvReturnLine(return_id=obj.id, **ln))
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/returns/{return_id}/submit", response_model=InvReturnOut)
def submit_return(
    return_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvReturn, return_id, "Return not found")
    _submit(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/returns/{return_id}/approve", response_model=InvReturnOut)
def approve_return(
    return_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("approve", "inv_transactions")),
):
    obj = _get_doc(db, InvReturn, return_id, "Return not found")
    if obj.status == InvDocStatus.APPROVED:
        raise HTTPException(status_code=400, detail="Document already approved")
    if obj.status == InvDocStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cancelled document cannot be approved")
    _assert_default_receiving_location(db, obj.lines)
    try:
        inventory_service.post_return(db, obj, user.id)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    obj.status = InvDocStatus.APPROVED
    obj.approved_by_id = user.id
    obj.approved_at = _now()
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/returns/{return_id}/cancel", response_model=InvReturnOut)
def cancel_return(
    return_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvReturn, return_id, "Return not found")
    _cancel(obj)
    db.commit()
    db.refresh(obj)
    return obj


# ---------------------------------------------------------------------------
# Transfers
# ---------------------------------------------------------------------------
@router.get("/transfers", response_model=List[InvTransferOut])
def list_transfers(
    status_filter: Optional[InvDocStatus] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_transactions")),
):
    q = db.query(InvTransfer)
    if status_filter is not None:
        q = q.filter(InvTransfer.status == status_filter)
    return q.order_by(InvTransfer.id.desc()).all()


@router.post("/transfers", response_model=InvTransferOut, status_code=201)
def create_transfer(
    payload: InvTransferCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    from app.models.inventory import InvTransferLine

    _validate_serial_lines(db, payload.lines)

    if payload.from_store_id == payload.to_store_id:
        raise HTTPException(status_code=400, detail="Source and destination store must differ")
    number = generate_next_document_number(
        db, "stock_transfer", default_prefix="TR-", default_padding=4
    )
    obj = InvTransfer(
        transfer_number=number,
        from_store_id=payload.from_store_id,
        to_store_id=payload.to_store_id,
        transfer_date=payload.transfer_date,
        notes=payload.notes,
        status=InvDocStatus.DRAFT,
    )
    db.add(obj)
    db.flush()
    for ln in payload.lines:
        db.add(InvTransferLine(transfer_id=obj.id, **ln.model_dump()))
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/transfers/{transfer_id}", response_model=InvTransferOut)
def update_transfer(
    transfer_id: int,
    payload: InvTransferUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    from app.models.inventory import InvTransferLine

    _validate_serial_lines(db, payload.lines)

    obj = _get_doc(db, InvTransfer, transfer_id, "Transfer not found")
    _assert_editable(obj)
    data = payload.model_dump(exclude_unset=True)
    lines = data.pop("lines", None)
    for k, v in data.items():
        setattr(obj, k, v)
    if lines is not None:
        _assert_default_receiving_location(db, lines)
        obj.lines.clear()
        db.flush()
        for ln in lines:
            db.add(InvTransferLine(transfer_id=obj.id, **ln))
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/transfers/{transfer_id}/submit", response_model=InvTransferOut)
def submit_transfer(
    transfer_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvTransfer, transfer_id, "Transfer not found")
    _submit(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/transfers/{transfer_id}/approve", response_model=InvTransferOut)
def approve_transfer(
    transfer_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("approve", "inv_transactions")),
):
    obj = _get_doc(db, InvTransfer, transfer_id, "Transfer not found")
    if obj.status == InvDocStatus.APPROVED:
        raise HTTPException(status_code=400, detail="Document already approved")
    if obj.status == InvDocStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cancelled document cannot be approved")
    _assert_default_receiving_location(db, obj.lines)
    try:
        inventory_service.post_transfer(db, obj, user.id)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    obj.status = InvDocStatus.APPROVED
    obj.approved_by_id = user.id
    obj.approved_at = _now()
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/transfers/{transfer_id}/cancel", response_model=InvTransferOut)
def cancel_transfer(
    transfer_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvTransfer, transfer_id, "Transfer not found")
    _cancel(obj)
    db.commit()
    db.refresh(obj)
    return obj


# ---------------------------------------------------------------------------
# Adjustments
# ---------------------------------------------------------------------------
@router.get("/adjustments", response_model=List[InvAdjustmentOut])
def list_adjustments(
    status_filter: Optional[InvDocStatus] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_transactions")),
):
    q = db.query(InvAdjustment)
    if status_filter is not None:
        q = q.filter(InvAdjustment.status == status_filter)
    return q.order_by(InvAdjustment.id.desc()).all()


@router.post("/adjustments", response_model=InvAdjustmentOut, status_code=201)
def create_adjustment(
    payload: InvAdjustmentCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    from app.models.inventory import InvAdjustmentLine

    _validate_serial_lines(db, payload.lines)

    for ln in payload.lines:
        if not ln.location_id or not db.get(InvLocation, ln.location_id):
            raise HTTPException(status_code=400, detail="Valid Location is required on every line")
        if not ln.store_id or not db.get(InvStore, ln.store_id):
            raise HTTPException(status_code=400, detail="Valid Store is required on every line")

    number = generate_next_document_number(
        db, "stock_adjustment", default_prefix="AD-", default_padding=4
    )
    obj = InvAdjustment(
        adj_number=number,
        adjustment_type=payload.adjustment_type,
        reason=payload.reason,
        adj_date=payload.adj_date,
        status=InvDocStatus.DRAFT,
    )
    db.add(obj)
    db.flush()
    for ln in payload.lines:
        db.add(InvAdjustmentLine(adj_id=obj.id, **ln.model_dump()))
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/adjustments/{adj_id}", response_model=InvAdjustmentOut)
def update_adjustment(
    adj_id: int,
    payload: InvAdjustmentUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    from app.models.inventory import InvAdjustmentLine

    _validate_serial_lines(db, payload.lines)

    for ln in payload.lines:
        if not ln.location_id or not db.get(InvLocation, ln.location_id):
            raise HTTPException(status_code=400, detail="Valid Location is required on every line")
        if not ln.store_id or not db.get(InvStore, ln.store_id):
            raise HTTPException(status_code=400, detail="Valid Store is required on every line")

    obj = _get_doc(db, InvAdjustment, adj_id, "Adjustment not found")
    _assert_editable(obj)
    data = payload.model_dump(exclude_unset=True)
    lines = data.pop("lines", None)
    for k, v in data.items():
        setattr(obj, k, v)
    if lines is not None:
        # Validate that all lines have valid store/location
        for ln in lines:
            if not ln.get("store_id") or not ln.get("location_id"):
                raise HTTPException(
                    status_code=400,
                    detail="All adjustment lines must have store and location specified"
                )
        obj.lines.clear()
        db.flush()
        for ln in lines:
            db.add(InvAdjustmentLine(adj_id=obj.id, **ln.copy()))
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/adjustments/{adj_id}/submit", response_model=InvAdjustmentOut)
def submit_adjustment(
    adj_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvAdjustment, adj_id, "Adjustment not found")
    _submit(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/adjustments/{adj_id}/approve", response_model=InvAdjustmentOut)
def approve_adjustment(
    adj_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("approve", "inv_transactions")),
):
    obj = _get_doc(db, InvAdjustment, adj_id, "Adjustment not found")
    if obj.status == InvDocStatus.APPROVED:
        raise HTTPException(status_code=400, detail="Document already approved")
    if obj.status == InvDocStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cancelled document cannot be approved")
    # Validate that all lines have valid store/location
    for line in obj.lines:
        if not line.store_id or not line.location_id:
            raise HTTPException(
                status_code=400,
                detail="All adjustment lines must have store and location specified"
            )
    try:
        inventory_service.post_adjustment(db, obj, user.id)
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=str(exc))
    obj.status = InvDocStatus.APPROVED
    obj.approved_by_id = user.id
    obj.approved_at = _now()
    db.commit()
    db.refresh(obj)
    return obj


@router.post("/adjustments/{adj_id}/cancel", response_model=InvAdjustmentOut)
def cancel_adjustment(
    adj_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "inv_transactions")),
):
    obj = _get_doc(db, InvAdjustment, adj_id, "Adjustment not found")
    _cancel(obj)
    db.commit()
    db.refresh(obj)
    return obj


# ---------------------------------------------------------------------------
# Bulk import helpers & endpoints for Goods Receipts and Adjustments
# ---------------------------------------------------------------------------
def _parse_import_date(raw: Optional[str]) -> date:
    text = (raw or "").strip()
    if not text:
        return date.today()
    # Handle Excel serial date numbers (e.g. "46022")
    if text.isdigit():
        try:
            from datetime import timedelta
            return date(1899, 12, 30) + timedelta(days=int(text))
        except Exception:
            pass
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%m/%d/%Y"):
        try:
            return datetime.strptime(text[:10], fmt).date()
        except ValueError:
            continue
    try:
        return date.fromisoformat(text[:10])
    except ValueError:
        raise ValueError(f"Invalid date '{raw}'. Use YYYY-MM-DD format.")


def _parse_serial_tokens(raw: Optional[str]) -> List[str]:
    if not raw:
        return []
    import re
    parts = [p.strip() for p in re.split(r"[,;\r\n]+", str(raw)) if p.strip()]
    return parts


def _resolve_import_item(db: Session, item_ref: str) -> Optional[InvItem]:
    ref = (item_ref or "").strip()
    if not ref:
        return None
    if ref.isdigit():
        by_id = db.get(InvItem, int(ref))
        if by_id:
            return by_id
    by_sku = db.query(InvItem).filter(InvItem.sku.ilike(ref)).first()
    if by_sku:
        return by_sku
    return db.query(InvItem).filter(InvItem.name.ilike(ref)).first()


def _build_bom_serials_for_import(
    db: Session,
    item_id: int,
    comp_raw: Optional[str],
) -> List[InvBomSerialIn]:
    """Map optional component serials string onto the item's active BOM slots.

    Supports either `PART_NO:SERIAL` pairs or a comma-separated list matched
    sequentially to mandatory (then remaining) BOM slots.
    """
    live_bom = _get_active_bom_for_item(db, item_id)
    if not live_bom:
        return []
    slots = _expand_bom_slots(live_bom)
    if not slots:
        return []

    tokens = _parse_serial_tokens(comp_raw)
    assigned: dict[int, str] = {}

    if tokens:
        has_pairs = any(":" in t for t in tokens)
        if has_pairs:
            for tok in tokens:
                if ":" not in tok:
                    continue
                pno, csn = tok.split(":", 1)
                pno_l = pno.strip().lower()
                csn_c = csn.strip()
                if not csn_c:
                    continue
                for idx, s in enumerate(slots):
                    if idx not in assigned and s.part_number.strip().lower() == pno_l:
                        assigned[idx] = csn_c
                        break
        else:
            # Prefer mandatory slots first if fewer tokens than total slots, else sequential
            mandatory_indices = [i for i, s in enumerate(slots) if s.is_serial_mandatory]
            target_indices = mandatory_indices if len(tokens) <= len(mandatory_indices) else list(range(len(slots)))
            for tok, idx in zip(tokens, target_indices):
                assigned[idx] = tok

    return [
        InvBomSerialIn(
            bom_id=s.bom_id,
            bom_line_id=s.bom_line_id,
            bom_code=s.bom_code,
            bom_name=s.bom_name,
            bom_version=s.bom_version,
            part_number=s.part_number,
            product_name=s.product_name,
            uom=s.uom,
            unit_index=s.unit_index,
            serial_no=assigned.get(idx) or None,
            is_serial_mandatory=s.is_serial_mandatory,
        )
        for idx, s in enumerate(slots)
    ]


@router.post("/goods-receipts/import", response_model=InvDocImportResult)
def import_goods_receipts(
    payload: InvGrImportRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    default_loc = db.query(InvLocation).filter(InvLocation.is_default.is_(True)).first()
    if not default_loc:
        raise HTTPException(
            status_code=400,
            detail="No default receiving location is configured. Please mark a location as Default in Inventory Configuration.",
        )

    result = InvDocImportResult()
    if not payload.rows:
        return result

    # Group rows by doc_ref (or (supplier, receipt_date) if doc_ref is blank)
    groups: dict[str, list[tuple[int, object]]] = {}
    for idx, row in enumerate(payload.rows, start=1):
        ref = (row.doc_ref or "").strip()
        if not ref:
            ref = f"__AUTO__:{(row.supplier or '').strip().lower()}|{(row.receipt_date or '').strip()}"
        groups.setdefault(ref, []).append((idx, row))

    for group_key, indexed_rows in groups.items():
        try:
            first_idx, first_row = indexed_rows[0]
            sup_ref = (first_row.supplier or "").strip()
            supplier = (
                db.query(InvSupplier)
                .filter((InvSupplier.name.ilike(sup_ref)) | (InvSupplier.code.ilike(sup_ref)))
                .first()
            )
            if not supplier:
                raise ValueError(f"Row {first_idx}: Supplier '{sup_ref}' not found.")

            r_date = _parse_import_date(first_row.receipt_date)
            notes = (first_row.notes or "").strip() or None

            gr_lines: list[InvGoodsReceiptLineCreate] = []
            for row_idx, row in indexed_rows:
                item = _resolve_import_item(db, row.item)
                if not item:
                    raise ValueError(f"Row {row_idx}: Item '{row.item}' not found (match by ID, SKU, or Name).")
                try:
                    qty_val = float(str(row.qty).strip())
                except Exception:
                    raise ValueError(f"Row {row_idx}: Invalid Qty '{row.qty}'.")
                if qty_val <= 0:
                    raise ValueError(f"Row {row_idx}: Qty must be greater than 0.")

                try:
                    unit_cost = float(str(row.unit_cost).strip()) if (row.unit_cost or "").strip() else float(item.purchase_price or 0)
                except Exception:
                    raise ValueError(f"Row {row_idx}: Invalid Unit Cost '{row.unit_cost}'.")

                if item.tracking_mode == "BY_SERIAL_NUMBER":
                    if abs(qty_val - round(qty_val)) > 1e-6:
                        raise ValueError(f"Row {row_idx}: Serial-tracked item '{item.name}' must have a whole-number Qty.")
                    int_qty = int(round(qty_val))
                    serials = _parse_serial_tokens(row.serial_numbers)
                    if len(serials) != int_qty:
                        raise ValueError(
                            f"Row {row_idx}: '{item.name}' requires {int_qty} serial number(s), got {len(serials)}."
                        )
                    # Optional per-unit component serials separated by '|'
                    comp_raw = (row.component_serials or "").strip()
                    comp_chunks = [c.strip() for c in comp_raw.split("|")] if "|" in comp_raw else [comp_raw] * int_qty
                    if len(comp_chunks) != int_qty:
                        comp_chunks = [comp_raw] * int_qty

                    for unit_i, sn in enumerate(serials):
                        existing_sn = (
                            db.query(InvSerial)
                            .filter(
                                InvSerial.item_id == item.id,
                                InvSerial.serial_no == sn,
                                InvSerial.status == InvSerialStatus.IN_STOCK,
                            )
                            .first()
                        )
                        if existing_sn:
                            raise ValueError(f"Row {row_idx}: Serial '{sn}' for '{item.name}' is already IN_STOCK.")
                        bom_serials = _build_bom_serials_for_import(db, item.id, comp_chunks[unit_i])
                        gr_lines.append(
                            InvGoodsReceiptLineCreate(
                                item_id=item.id,
                                store_id=default_loc.store_id,
                                location_id=default_loc.id,
                                qty=1.0,
                                unit_cost=unit_cost,
                                serial_no=sn,
                                bom_serials=bom_serials,
                            )
                        )
                else:
                    bom_serials = _build_bom_serials_for_import(db, item.id, row.component_serials)
                    gr_lines.append(
                        InvGoodsReceiptLineCreate(
                            item_id=item.id,
                            store_id=default_loc.store_id,
                            location_id=default_loc.id,
                            qty=qty_val,
                            unit_cost=unit_cost,
                            serial_no="",
                            bom_serials=bom_serials,
                        )
                    )

            _validate_serial_lines(db, gr_lines)
            normalized_bom = _validate_gr_bom_serials(db, gr_lines, use_live_bom_when_empty=True)

            number = generate_next_document_number(
                db, "goods_receipt", default_prefix="GR-", default_padding=4
            )
            obj = InvGoodsReceipt(
                gr_number=number,
                supplier_id=supplier.id,
                receipt_date=r_date,
                notes=notes,
                status=InvDocStatus.DRAFT,
                received_by_id=user.id,
            )
            db.add(obj)
            db.flush()
            for l_idx, ln in enumerate(gr_lines):
                line_data = ln.model_dump(exclude={"bom_serials"})
                gr_line = InvGoodsReceiptLine(gr_id=obj.id, **line_data)
                for bs in normalized_bom[l_idx]:
                    gr_line.bom_serials.append(InvGoodsReceiptLineBomSerial(**bs.model_dump()))
                db.add(gr_line)
            db.flush()

            if payload.auto_approve:
                inventory_service.post_goods_receipt(db, obj, user.id)
                obj.status = InvDocStatus.APPROVED
                obj.approved_by_id = user.id
                obj.approved_at = _now()

            db.commit()
            result.documents_created += 1
            result.lines_created += len(gr_lines)
        except HTTPException as exc:
            db.rollback()
            result.failed += len(indexed_rows)
            result.errors.append(f"Doc '{group_key}': {exc.detail}")
        except ValueError as exc:
            db.rollback()
            result.failed += len(indexed_rows)
            result.errors.append(f"Doc '{group_key}': {exc}")
        except Exception as exc:
            db.rollback()
            result.failed += len(indexed_rows)
            result.errors.append(f"Doc '{group_key}': {exc}")

    return result


def _parse_traceability_pdf_bytes(pdf_bytes: bytes) -> tuple[str, list[dict]]:
    """Extract Reference, [Part #] Product, Date, Lot/Serial #, and Qty rows from a Traceability Report PDF."""
    import io
    import re
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(pdf_bytes))

    skip_prefixes = (
        "traceability report",
        "reference",
        "konwert india motors",
        "india motors",
        "sf no",
        "near psbb",
        "coimbatore",
        "gstin",
        "konwert",
    )
    ref_pat = re.compile(r"^(?=[A-Z0-9/-]*[A-Z])[A-Z0-9]+(?:/[A-Z0-9-]+){1,}\b")
    date_pat = re.compile(r"(\d{2}/\d{2}/\d{4}|\d{4}-\d{2}-\d{2})(?:\s+\d{2}:\d{2}(?::\d{2})?(?:\s*(?:am|pm))?)?", re.IGNORECASE)
    qty_pat = re.compile(r"(\d+(?:\.\d+)?)(?:\s+[A-Za-z][A-Za-z'\u2019.-]*)?\s*$", re.IGNORECASE)
    part_pat = re.compile(r"\[([^\]]+)\]")

    def _extract_with_mode(use_layout: bool) -> tuple[str, list[dict]]:
        full_lines: list[str] = []
        header_ref = ""

        for page in reader.pages:
            if use_layout:
                try:
                    txt = page.extract_text(extraction_mode="layout") or ""
                except TypeError:
                    txt = page.extract_text() or ""
            else:
                txt = page.extract_text() or ""

            for raw_line in txt.splitlines():
                line = raw_line.strip()
                if not line:
                    continue
                ref_m = re.search(r"Reference:\s*([A-Z0-9/_-]+)", line, re.IGNORECASE)
                if ref_m and not header_ref:
                    header_ref = ref_m.group(1).strip()
                low = line.lower()
                if any(low.startswith(p) for p in skip_prefixes) and "[" not in line:
                    continue
                if "lot/serial #" in low and "quantity" in low:
                    continue
                full_lines.append(line)

        # Group wrapped lines into logical table rows.
        # A line starting with [PART_NO] only starts a new row if the current block already has a '['.
        row_blocks: list[str] = []
        for line in full_lines:
            is_ref_start = bool(ref_pat.match(line))
            is_part_start = line.startswith("[") and "]" in line
            if is_ref_start:
                row_blocks.append(line)
            elif is_part_start:
                if not row_blocks or "[" in row_blocks[-1]:
                    row_blocks.append(line)
                else:
                    row_blocks[-1] = f"{row_blocks[-1]}  {line}"
            elif row_blocks:
                row_blocks[-1] = f"{row_blocks[-1]}  {line}"

        parsed: list[dict] = []
        for block in row_blocks:
            pm = part_pat.search(block)
            dm = date_pat.search(block)
            qm = qty_pat.search(block)
            if not pm or not dm or not qm:
                continue

            part_no = pm.group(1).strip()
            rm = ref_pat.match(block)
            row_ref = rm.group(0).strip() if rm else (header_ref or "PDF-IMPORT")
            if not header_ref and row_ref:
                header_ref = row_ref

            product_name = re.sub(r"\s+", " ", block[pm.end():dm.start()]).strip()
            raw_date = dm.group(1).strip()
            try:
                iso_date = _parse_import_date(raw_date).isoformat()
            except ValueError:
                iso_date = date.today().isoformat()

            qty_val = float(qm.group(1))
            mid = block[dm.end():qm.start()].strip()
            # Strip standalone leading am/pm if it wrapped onto the next line
            mid = re.sub(r"^(?:am|pm)\b\s*", "", mid, flags=re.IGNORECASE).strip()

            cols = [c.strip() for c in re.split(r"\s{2,}", mid) if c.strip()]
            serial_no = ""
            loc_prefixes = ("WH/", "RFC-", "PRODUCTION")
            if cols:
                first_col_up = cols[0].upper()
                if len(cols) >= 3 and not first_col_up.startswith(loc_prefixes):
                    serial_no = cols[0]
                elif len(cols) == 2 and " " not in cols[0] and not first_col_up.startswith(loc_prefixes):
                    if cols[1].upper().startswith(loc_prefixes):
                        serial_no = cols[0]
                elif len(cols) == 1:
                    tokens = cols[0].split()
                    if len(tokens) >= 3 and not tokens[0].upper().startswith(loc_prefixes):
                        serial_no = tokens[0]

            parsed.append(
                {
                    "reference": row_ref,
                    "part_number": part_no,
                    "product_name": product_name,
                    "receipt_date": iso_date,
                    "serial_no": serial_no,
                    "qty": qty_val,
                }
            )
        return header_ref, parsed

    header_ref, rows = _extract_with_mode(use_layout=True)
    if not rows:
        header_ref2, rows2 = _extract_with_mode(use_layout=False)
        if rows2:
            return header_ref2 or header_ref, rows2
    return header_ref, rows


@router.post("/goods-receipts/import-pdf/preview", response_model=InvGrPdfPreviewResponse)
async def preview_goods_receipt_pdf(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a valid .pdf file.")
    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Uploaded PDF file is empty.")

    try:
        header_ref, raw_rows = _parse_traceability_pdf_bytes(pdf_bytes)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse PDF: {exc}")

    if not raw_rows:
        raise HTTPException(
            status_code=400,
            detail="No product rows found in PDF. Ensure the PDF is a Traceability Report with [PartNo] Product, Date, and Quantity.",
        )

    resp = InvGrPdfPreviewResponse(reference=header_ref or raw_rows[0]["reference"], total_rows=len(raw_rows))
    seen_serials: set[tuple[int, str]] = set()

    for idx, r in enumerate(raw_rows, start=1):
        pno = r["part_number"]
        pname = r["product_name"]
        sn = (r["serial_no"] or "").strip()
        qty_val = float(r["qty"])

        item = (
            db.query(InvItem)
            .filter(
                or_(
                    InvItem.internal_reference.ilike(pno),
                    InvItem.sku.ilike(pno),
                    InvItem.name.ilike(pname),
                )
            )
            .first()
        )

        if not item:
            resp.new_items_count += 1
            resp.rows.append(
                InvGrPdfParsedRow(
                    row_index=idx,
                    reference=r["reference"],
                    part_number=pno,
                    product_name=pname,
                    receipt_date=r["receipt_date"],
                    serial_no=sn,
                    qty=qty_val,
                    status="NEW_PRODUCT",
                    message=f"Part '{pno}' ({pname}) not found in Stock Catalogue. Create product first.",
                )
            )
            continue

        row_status = "READY"
        msg = None
        if sn:
            if abs(qty_val - 1.0) > 1e-6:
                row_status = "ERROR"
                msg = f"Serial-numbered row must have Qty = 1 (got {qty_val})."
            elif (item.id, sn.lower()) in seen_serials:
                row_status = "ERROR"
                msg = f"Duplicate serial '{sn}' in this PDF."
            else:
                existing_sn = (
                    db.query(InvSerial)
                    .filter(
                        InvSerial.item_id == item.id,
                        InvSerial.serial_no == sn,
                        InvSerial.status == InvSerialStatus.IN_STOCK,
                    )
                    .first()
                )
                if existing_sn:
                    row_status = "ERROR"
                    msg = f"Serial '{sn}' is already IN_STOCK in ERP."
                seen_serials.add((item.id, sn.lower()))
        elif item.tracking_mode == "BY_SERIAL_NUMBER":
            row_status = "ERROR"
            msg = f"'{item.name}' requires a Serial Number."
        elif qty_val <= 0:
            row_status = "ERROR"
            msg = "Qty must be greater than 0."

        if row_status == "READY":
            resp.ready_count += 1
        else:
            resp.error_count += 1

        resp.rows.append(
            InvGrPdfParsedRow(
                row_index=idx,
                reference=r["reference"],
                part_number=pno,
                product_name=pname,
                receipt_date=r["receipt_date"],
                serial_no=sn,
                qty=qty_val,
                item_id=item.id,
                matched_item_name=item.name,
                tracking_mode=item.tracking_mode,
                status=row_status,
                message=msg,
            )
        )

    return resp


@router.post("/goods-receipts/import-pdf/confirm", response_model=InvDocImportResult)
def confirm_goods_receipt_pdf(
    payload: InvGrPdfConfirmRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    default_loc = db.query(InvLocation).filter(InvLocation.is_default.is_(True)).first()
    if not default_loc:
        raise HTTPException(
            status_code=400,
            detail="No default receiving location is configured. Please mark a location as Default in Inventory Configuration.",
        )

    supplier = db.get(InvSupplier, payload.supplier_id)
    if not supplier:
        raise HTTPException(status_code=400, detail="Valid Supplier is required.")

    result = InvDocImportResult()
    if not payload.rows:
        return result

    groups: dict[str, list] = {}
    for row in payload.rows:
        ref = (row.reference or "").strip() or "PDF-IMPORT"
        groups.setdefault(ref, []).append(row)

    for ref, group_rows in groups.items():
        try:
            r_date = _parse_import_date(group_rows[0].receipt_date)
            gr_lines: list[InvGoodsReceiptLineCreate] = []
            for r in group_rows:
                item = db.get(InvItem, r.item_id)
                if not item:
                    raise ValueError(f"Item #{r.item_id} not found.")
                sn = (r.serial_no or "").strip()
                if sn and abs(float(r.qty) - 1.0) > 1e-6:
                    raise ValueError(f"Serial '{sn}' for '{item.name}' must have Qty = 1.")
                if item.tracking_mode == "BY_SERIAL_NUMBER" and not sn:
                    raise ValueError(f"Serial number is required for '{item.name}'.")
                if sn:
                    existing_sn = (
                        db.query(InvSerial)
                        .filter(
                            InvSerial.item_id == item.id,
                            InvSerial.serial_no == sn,
                            InvSerial.status == InvSerialStatus.IN_STOCK,
                        )
                        .first()
                    )
                    if existing_sn:
                        raise ValueError(f"Serial '{sn}' for '{item.name}' is already IN_STOCK.")

                gr_lines.append(
                    InvGoodsReceiptLineCreate(
                        item_id=item.id,
                        store_id=default_loc.store_id,
                        location_id=default_loc.id,
                        qty=1.0 if sn else float(r.qty),
                        unit_cost=float(item.purchase_price or 0),
                        serial_no=sn,
                    )
                )

            _validate_serial_lines(db, gr_lines)
            normalized_bom = _validate_gr_bom_serials(db, gr_lines, use_live_bom_when_empty=True)

            number = generate_next_document_number(
                db, "goods_receipt", default_prefix="GR-", default_padding=4
            )
            obj = InvGoodsReceipt(
                gr_number=number,
                supplier_id=supplier.id,
                receipt_date=r_date,
                notes=f"Ref: {ref}",
                status=InvDocStatus.DRAFT,
                received_by_id=user.id,
            )
            db.add(obj)
            db.flush()
            for l_idx, ln in enumerate(gr_lines):
                line_data = ln.model_dump(exclude={"bom_serials"})
                gr_line = InvGoodsReceiptLine(gr_id=obj.id, **line_data)
                for bs in normalized_bom[l_idx]:
                    gr_line.bom_serials.append(InvGoodsReceiptLineBomSerial(**bs.model_dump()))
                db.add(gr_line)
            db.flush()

            if payload.auto_approve:
                inventory_service.post_goods_receipt(db, obj, user.id)
                obj.status = InvDocStatus.APPROVED
                obj.approved_by_id = user.id
                obj.approved_at = _now()

            db.commit()
            result.documents_created += 1
            result.lines_created += len(gr_lines)
        except HTTPException as exc:
            db.rollback()
            result.failed += len(group_rows)
            result.errors.append(f"Ref '{ref}': {exc.detail}")
        except ValueError as exc:
            db.rollback()
            result.failed += len(group_rows)
            result.errors.append(f"Ref '{ref}': {exc}")
        except Exception as exc:
            db.rollback()
            result.failed += len(group_rows)
            result.errors.append(f"Ref '{ref}': {exc}")

    return result


@router.post("/adjustments/import", response_model=InvDocImportResult)
def import_adjustments(
    payload: InvAdjImportRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "inv_transactions")),
):
    from app.models.inventory import InvAdjustmentLine

    default_loc = db.query(InvLocation).filter(InvLocation.is_default.is_(True)).first()
    result = InvDocImportResult()
    if not payload.rows:
        return result

    groups: dict[str, list[tuple[int, object]]] = {}
    for idx, row in enumerate(payload.rows, start=1):
        ref = (row.doc_ref or "").strip()
        if not ref:
            ref = f"__AUTO__:{(row.adjustment_type or 'COUNT').strip().upper()}|{(row.adj_date or '').strip()}"
        groups.setdefault(ref, []).append((idx, row))

    for group_key, indexed_rows in groups.items():
        try:
            first_idx, first_row = indexed_rows[0]
            raw_type = (first_row.adjustment_type or "COUNT").strip().upper().replace(" ", "_")
            try:
                adj_type = InvAdjustmentType(raw_type)
            except ValueError:
                raise ValueError(
                    f"Row {first_idx}: Invalid Adjustment Type '{first_row.adjustment_type}'. Use COUNT, DAMAGE, WRITE_OFF, or OTHER."
                )

            a_date = _parse_import_date(first_row.adj_date)
            reason = (first_row.reason or "").strip() or None
            is_outward_type = adj_type in (InvAdjustmentType.DAMAGE, InvAdjustmentType.WRITE_OFF)

            adj_lines: list[InvAdjustmentLineCreate] = []
            for row_idx, row in indexed_rows:
                item = _resolve_import_item(db, row.item)
                if not item:
                    raise ValueError(f"Row {row_idx}: Item '{row.item}' not found (match by ID, SKU, or Name).")

                # Resolve Store & Location (fallback to default_loc if blank)
                store_ref = (row.store or "").strip()
                loc_ref = (row.location or "").strip()
                store_obj = (
                    db.query(InvStore)
                    .filter((InvStore.name.ilike(store_ref)) | (InvStore.code.ilike(store_ref)))
                    .first()
                    if store_ref
                    else None
                )
                if store_ref and not store_obj:
                    raise ValueError(f"Row {row_idx}: Store '{store_ref}' not found.")

                if loc_ref:
                    loc_q = db.query(InvLocation).filter(
                        (InvLocation.name.ilike(loc_ref)) | (InvLocation.code.ilike(loc_ref))
                    )
                    if store_obj:
                        loc_q = loc_q.filter(InvLocation.store_id == store_obj.id)
                    loc_obj = loc_q.first()
                    if not loc_obj:
                        raise ValueError(f"Row {row_idx}: Location '{loc_ref}' not found.")
                    store_id = loc_obj.store_id
                    location_id = loc_obj.id
                elif store_obj:
                    loc_obj = db.query(InvLocation).filter(InvLocation.store_id == store_obj.id, InvLocation.is_active.is_(True)).first()
                    if not loc_obj:
                        raise ValueError(f"Row {row_idx}: No active location found for Store '{store_obj.name}'.")
                    store_id = store_obj.id
                    location_id = loc_obj.id
                elif default_loc:
                    store_id = default_loc.store_id
                    location_id = default_loc.id
                else:
                    raise ValueError(f"Row {row_idx}: Store and Location are required.")

                try:
                    qty_val = float(str(row.qty).strip())
                except Exception:
                    raise ValueError(f"Row {row_idx}: Invalid Qty '{row.qty}'.")
                if abs(qty_val) < 1e-6:
                    raise ValueError(f"Row {row_idx}: Qty cannot be 0.")

                if is_outward_type and qty_val > 0:
                    qty_val = -qty_val

                try:
                    unit_cost = float(str(row.unit_cost).strip()) if (row.unit_cost or "").strip() else float(item.purchase_price or 0)
                except Exception:
                    raise ValueError(f"Row {row_idx}: Invalid Unit Cost '{row.unit_cost}'.")

                if item.tracking_mode == "BY_SERIAL_NUMBER":
                    abs_qty = abs(qty_val)
                    if abs(abs_qty - round(abs_qty)) > 1e-6:
                        raise ValueError(f"Row {row_idx}: Serial-tracked item '{item.name}' must have a whole-number Qty.")
                    int_qty = int(round(abs_qty))
                    sign = 1.0 if qty_val > 0 else -1.0
                    serials = _parse_serial_tokens(row.serial_numbers)
                    if len(serials) != int_qty:
                        raise ValueError(
                            f"Row {row_idx}: '{item.name}' requires {int_qty} serial number(s), got {len(serials)}."
                        )
                    for sn in serials:
                        existing_sn = (
                            db.query(InvSerial)
                            .filter(InvSerial.item_id == item.id, InvSerial.serial_no == sn)
                            .first()
                        )
                        if sign > 0 and existing_sn and existing_sn.status == InvSerialStatus.IN_STOCK:
                            raise ValueError(f"Row {row_idx}: Serial '{sn}' for '{item.name}' is already IN_STOCK.")
                        if sign < 0 and (not existing_sn or existing_sn.status != InvSerialStatus.IN_STOCK):
                            raise ValueError(f"Row {row_idx}: Serial '{sn}' for '{item.name}' is not currently IN_STOCK.")
                        adj_lines.append(
                            InvAdjustmentLineCreate(
                                item_id=item.id,
                                store_id=store_id,
                                location_id=location_id,
                                qty=sign,
                                unit_cost=unit_cost,
                                serial_no=sn,
                            )
                        )
                else:
                    adj_lines.append(
                        InvAdjustmentLineCreate(
                            item_id=item.id,
                            store_id=store_id,
                            location_id=location_id,
                            qty=qty_val,
                            unit_cost=unit_cost,
                            serial_no="",
                        )
                    )

            _validate_serial_lines(db, adj_lines)

            number = generate_next_document_number(
                db, "stock_adjustment", default_prefix="AD-", default_padding=4
            )
            obj = InvAdjustment(
                adj_number=number,
                adjustment_type=adj_type,
                reason=reason,
                adj_date=a_date,
                status=InvDocStatus.DRAFT,
            )
            db.add(obj)
            db.flush()
            for ln in adj_lines:
                db.add(InvAdjustmentLine(adj_id=obj.id, **ln.model_dump()))
            db.flush()

            if payload.auto_approve:
                inventory_service.post_adjustment(db, obj, user.id)
                obj.status = InvDocStatus.APPROVED
                obj.approved_by_id = user.id
                obj.approved_at = _now()

            db.commit()
            result.documents_created += 1
            result.lines_created += len(adj_lines)
        except HTTPException as exc:
            db.rollback()
            result.failed += len(indexed_rows)
            result.errors.append(f"Doc '{group_key}': {exc.detail}")
        except ValueError as exc:
            db.rollback()
            result.failed += len(indexed_rows)
            result.errors.append(f"Doc '{group_key}': {exc}")
        except Exception as exc:
            db.rollback()
            result.failed += len(indexed_rows)
            result.errors.append(f"Doc '{group_key}': {exc}")

    return result


# ===========================================================================
# Dashboard
# ===========================================================================
@router.get("/dashboard", response_model=InvDashboardOut)
def dashboard(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_dashboard")),
):
    from app.models.inventory import InvIssueLine

    by_item = inventory_service.available_qty_by_item(db)
    items = {i.id: i for i in db.query(InvItem).all()}

    low_stock: List[InvLowStockItem] = []
    out_of_stock: List[InvLowStockItem] = []
    for item_id, qty in by_item.items():
        item = items.get(item_id)
        if not item:
            continue
        if qty <= 0:
            out_of_stock.append(
                InvLowStockItem(
                    item_id=item.id, sku=item.sku, name=item.name,
                    available_qty=qty, reorder_level=item.reorder_level,
                    reorder_qty=item.reorder_qty,
                )
            )
        elif item.reorder_level and qty <= item.reorder_level:
            low_stock.append(
                InvLowStockItem(
                    item_id=item.id, sku=item.sku, name=item.name,
                    available_qty=qty, reorder_level=item.reorder_level,
                    reorder_qty=item.reorder_qty,
                )
            )

    pending_pos = [
        InvPendingDoc(id=p.id, number=p.po_number, status=p.status.value,
                      date=p.expected_date.isoformat() if p.expected_date else None)
        for p in db.query(InvPurchaseOrder)
        .filter(InvPurchaseOrder.status == InvDocStatus.PENDING_APPROVAL)
        .all()
    ]
    pending_grs = [
        InvPendingDoc(id=g.id, number=g.gr_number, status=g.status.value,
                      date=g.receipt_date.isoformat() if g.receipt_date else None)
        for g in db.query(InvGoodsReceipt)
        .filter(InvGoodsReceipt.status == InvDocStatus.PENDING_APPROVAL)
        .all()
    ]

    # Parts issued to open service jobs
    open_statuses = ["OPEN", "ACKNOWLEDGED", "ASSIGNED", "IN_PROGRESS"]
    issued_rows = (
        db.query(InvIssueLine, InvIssue, VSComplaint)
        .join(InvIssue, InvIssueLine.issue_id == InvIssue.id)
        .join(VSComplaint, InvIssue.complaint_id == VSComplaint.id)
        .filter(InvIssue.status == InvDocStatus.APPROVED)
        .filter(VSComplaint.status.in_(open_statuses))
        .all()
    )
    issued_map: dict[int, InvIssuedToJob] = {}
    for line, issue, complaint in issued_rows:
        key = issue.id
        if key not in issued_map:
            issued_map[key] = InvIssuedToJob(
                issue_id=issue.id,
                issue_number=issue.issue_number,
                complaint_id=complaint.id,
                complaint_no=complaint.complaint_no,
                vehicle_number=None,
                qty=0.0,
                total_cost=0.0,
            )
        issued_map[key].qty += float(line.qty)
        issued_map[key].total_cost += float(line.unit_cost) * float(line.qty)

    recent = [
        InvRecentMove(
            id=m.id, item_id=m.item_id,
            item_name=items[m.item_id].name if m.item_id in items else str(m.item_id),
            move_type=m.move_type.value, qty=m.qty,
            total_cost=float(m.total_cost), document_no=m.document_no,
            created_at=m.created_at,
        )
        for m in db.query(InvStockMove).order_by(InvStockMove.id.desc()).limit(10).all()
    ]

    return InvDashboardOut(
        total_stock_value=inventory_service.stock_value(db),
        low_stock=low_stock,
        out_of_stock=out_of_stock,
        pending_purchase_orders=pending_pos,
        pending_goods_receipts=pending_grs,
        issued_to_open_jobs=list(issued_map.values()),
        recent_movements=recent,
    )


# ===========================================================================
# Reports
# ===========================================================================
@router.get("/reports/valuation", response_model=List[InvValuationRow])
def report_valuation(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_reports")),
):
    rows = []
    items = {i.id: i for i in db.query(InvItem).all()}
    agg: dict[int, float] = {}
    val: dict[int, float] = {}
    for bal in db.query(InvStockBalance).all():
        agg[bal.item_id] = agg.get(bal.item_id, 0.0) + float(bal.qty or 0)
        val[bal.item_id] = val.get(bal.item_id, 0.0) + float(bal.qty or 0) * float(bal.avg_cost or 0)
    for item_id, qty in agg.items():
        item = items.get(item_id)
        if not item:
            continue
        avg = (val[item_id] / qty) if qty else 0.0
        rows.append(
            InvValuationRow(
                item_id=item.id, sku=item.sku, name=item.name,
                qty=qty, avg_cost=avg, total_value=val[item_id],
            )
        )
    return rows


@router.get("/reports/low-stock", response_model=List[InvLowStockItem])
def report_low_stock(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_reports")),
):
    by_item = inventory_service.available_qty_by_item(db)
    items = {i.id: i for i in db.query(InvItem).filter(InvItem.is_active == True).all()}  # noqa: E712
    out = []
    for item_id, item in items.items():
        qty = by_item.get(item_id, 0.0)
        if qty <= 0 or (item.reorder_level and qty <= item.reorder_level):
            out.append(
                InvLowStockItem(
                    item_id=item.id, sku=item.sku, name=item.name,
                    available_qty=qty, reorder_level=item.reorder_level,
                    reorder_qty=item.reorder_qty,
                )
            )
    return out


@router.get("/reports/non-moving", response_model=List[InvNonMovingRow])
def report_non_moving(
    days: int = Query(90, ge=1),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_reports")),
):
    from datetime import timedelta

    cutoff = _now() - timedelta(days=days)
    last_move: dict[int, datetime] = {}
    for m in db.query(InvStockMove).filter(InvStockMove.created_at >= cutoff).all():
        last_move[m.item_id] = m.created_at
    by_item = inventory_service.available_qty_by_item(db)
    items = {i.id: i for i in db.query(InvItem).all()}
    out = []
    for item_id, qty in by_item.items():
        if qty <= 0:
            continue
        item = items.get(item_id)
        if not item:
            continue
        if item_id not in last_move:
            out.append(
                InvNonMovingRow(
                    item_id=item.id, sku=item.sku, name=item.name,
                    qty=qty, last_move_date=None,
                )
            )
    return out


@router.get("/reports/usage", response_model=List[InvUsageRow])
def report_usage(
    complaint_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_reports")),
):
    from app.models.inventory import InvIssueLine

    q = (
        db.query(InvIssueLine.item_id, InvIssueLine.qty, InvIssueLine.unit_cost)
        .join(InvIssue, InvIssueLine.issue_id == InvIssue.id)
        .filter(InvIssue.status == InvDocStatus.APPROVED)
    )
    if complaint_id is not None:
        q = q.filter(InvIssue.complaint_id == complaint_id)
    items = {i.id: i for i in db.query(InvItem).all()}
    agg: dict[int, tuple[float, float]] = {}
    for item_id, qty, cost in q.all():
        q_v, c_v = agg.get(item_id, (0.0, 0.0))
        agg[item_id] = (q_v + float(qty), c_v + float(cost) * float(qty))
    out = []
    for item_id, (qty, cost) in agg.items():
        item = items.get(item_id)
        out.append(
            InvUsageRow(
                item_id=item_id,
                sku=item.sku if item else str(item_id),
                name=item.name if item else str(item_id),
                qty=qty, total_cost=cost,
            )
        )
    return out


@router.get("/reports/purchase-history", response_model=List[InvGoodsReceiptOut])
def report_purchase_history(
    supplier_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_reports")),
):
    q = db.query(InvGoodsReceipt).filter(InvGoodsReceipt.status == InvDocStatus.APPROVED)
    if supplier_id is not None:
        q = q.filter(InvGoodsReceipt.supplier_id == supplier_id)
    return q.order_by(InvGoodsReceipt.id.desc()).all()


@router.get("/reports/returns-adjustments", response_model=List[dict])
def report_returns_adjustments(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "inv_reports")),
):
    out: List[dict] = []
    for r in db.query(InvReturn).filter(InvReturn.status == InvDocStatus.APPROVED).all():
        out.append({
            "type": "return",
            "number": r.return_number,
            "return_type": r.return_type.value,
            "date": r.return_date.isoformat() if r.return_date else None,
        })
    for a in db.query(InvAdjustment).filter(InvAdjustment.status == InvDocStatus.APPROVED).all():
        out.append({
            "type": "adjustment",
            "number": a.adj_number,
            "adjustment_type": a.adjustment_type.value,
            "date": a.adj_date.isoformat() if a.adj_date else None,
        })
    return out