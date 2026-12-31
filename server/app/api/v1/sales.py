from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from app.core.deps import require_permission
from app.db.session import get_db
from app.models.document_sequence import DocumentSequence
from app.models.finance_company import FinanceCompany
from app.models.inventory import (
    InvDocStatus,
    InvIssue,
    InvIssueLine,
    InvItem,
    InvLocation,
    InvMoveType,
    InvSerial,
    InvSerialStatus,
    InvStockBalance,
    InvTaxRate,
    InvUnit,
)
from app.models.sales import (
    SalesQuotation,
    SalesQuotationLine,
    SalesQuoteStatus,
    SalesTemplate,
    SalesTemplateLine,
)
from app.models.user import User
from app.schemas.sales import (
    SalesQuotationCreate,
    SalesQuotationLineIn,
    SalesQuotationOut,
    SalesQuotationStatusUpdate,
    SalesQuotationUpdate,
    SalesTemplateCreate,
    SalesTemplateLineIn,
    SalesTemplateOut,
    SalesTemplateUpdate,
)
from app.services import inventory_service
from app.services.customer_service import sync_customer_from_sale
from app.services.document_numbering import generate_next_document_number

router = APIRouter(prefix="/sales", tags=["sales"])


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _next_quote_no(db: Session) -> str:
    return generate_next_document_number(
        db,
        document_type="sales_quote",
        default_prefix="SQ-",
        default_padding=4,
        default_name="Sales Quotation",
        default_description="Auto-generated Sales Quotation number",
    )


def _next_order_no(db: Session) -> str:
    return generate_next_document_number(
        db,
        document_type="sales_order",
        default_prefix="SO-",
        default_padding=4,
        default_name="Sales Order",
        default_description="Auto-generated Sales Order number",
    )


def _next_invoice_no(db: Session) -> str:
    return generate_next_document_number(
        db,
        document_type="sales_invoice",
        default_prefix="SINV-",
        default_padding=4,
        default_name="Sales Tax Invoice",
        default_description="Auto-generated Sales Tax Invoice number",
    )


def _resolve_line_fields(
    db: Session,
    ln: SalesQuotationLineIn | SalesTemplateLineIn,
    *,
    from_master: bool = True,
) -> dict:
    unit_name = ln.unit_name
    tax_pct = float(ln.tax_pct or 0.0)
    product_name = ln.product_name.strip()
    unit_id = ln.unit_id
    tax_rate_id = ln.tax_rate_id
    unit_price = float(ln.unit_price or 0.0)

    if ln.item_id and from_master:
        item = db.query(InvItem).filter(InvItem.id == ln.item_id).first()
        if item:
            product_name = item.name
            unit_id = item.unit_id
            unit_name = None
            tax_rate_id = item.tax_rate_id
            unit_price = float(item.sales_price or 0.0)
            tax_pct = float(item.sales_tax_pct or 0.0)

    if unit_id and not unit_name:
        unit = db.query(InvUnit).filter(InvUnit.id == unit_id).first()
        if unit:
            unit_name = unit.name

    if tax_rate_id:
        tr = db.query(InvTaxRate).filter(InvTaxRate.id == tax_rate_id).first()
        if tr and (from_master or tax_pct == 0.0):
            tax_pct = float(tr.rate or 0.0)

    qty = float(ln.qty)
    line_sub = round(qty * unit_price, 2)
    tax_amount = round(line_sub * (tax_pct / 100.0), 2)
    line_total = round(line_sub + tax_amount, 2)

    return {
        "item_id": ln.item_id,
        "product_name": product_name,
        "qty": qty,
        "unit_id": unit_id,
        "unit_name": unit_name,
        "unit_price": unit_price,
        "tax_rate_id": tax_rate_id,
        "tax_pct": tax_pct,
        "tax_amount": tax_amount,
        "line_total": line_total,
    }


def _to_quote_out(q: SalesQuotation) -> SalesQuotationOut:
    return SalesQuotationOut(
        id=q.id,
        quote_no=q.quote_no,
        order_no=q.order_no,
        invoice_no=q.invoice_no,
        status=q.status,
        customer_id=q.customer_id,
        customer_name=q.customer_name,
        customer_address=q.customer_address,
        city=q.city,
        pin_code=q.pin_code,
        customer_phone=q.customer_phone,
        template_id=q.template_id,
        template_name=q.template_name or (q.template.name if q.template else None),
        quote_date=q.quote_date,
        expiry_date=q.expiry_date,
        finance_company_id=q.finance_company_id,
        finance_company_name=q.finance_company_name or (q.finance_company.name if q.finance_company else None),
        vehicle_number=q.vehicle_number,
        chassis_number=q.chassis_number,
        vehicle_year=q.vehicle_year,
        do_number=q.do_number,
        down_payment=float(q.down_payment or 0),
        balance_by_finance=float(q.balance_by_finance or 0),
        subtotal=float(q.subtotal or 0),
        tax_total=float(q.tax_total or 0),
        grand_total=float(q.grand_total or 0),
        notes=q.notes,
        stock_deducted=bool(q.stock_deducted),
        lines=[
            {
                "id": ln.id,
                "item_id": ln.item_id,
                "product_name": ln.product_name,
                "qty": float(ln.qty),
                "unit_id": ln.unit_id,
                "unit_name": ln.unit_name,
                "unit_price": float(ln.unit_price),
                "tax_rate_id": ln.tax_rate_id,
                "tax_pct": float(ln.tax_pct),
                "tax_amount": float(ln.tax_amount),
                "line_total": float(ln.line_total),
                "serial_numbers": ln.serial_numbers,
            }
            for ln in q.lines
        ],
        created_at=q.created_at,
        updated_at=q.updated_at,
    )


def _deduct_stock_for_quotation(db: Session, q: SalesQuotation, user_id: int) -> None:
    """Deduct stock from the default inventory store/location when a Sales Order is confirmed."""
    item_lines = [ln for ln in q.lines if ln.item_id is not None and float(ln.qty) > 0]
    if not item_lines:
        return

    default_loc = (
        db.query(InvLocation)
        .filter(InvLocation.is_active.is_(True))
        .order_by(InvLocation.is_default.desc(), InvLocation.id.asc())
        .first()
    )

    for ln in item_lines:
        item = db.query(InvItem).filter(InvItem.id == ln.item_id).first()
        if item and (item.item_type or "").upper() == "SERVICE":
            continue
        if item and item.tracking_mode == "BY_SERIAL_NUMBER":
            needed = int(round(float(ln.qty or 0)))
            if abs(float(ln.qty or 0) - needed) > 1e-6 or needed <= 0:
                raise HTTPException(
                    status_code=400,
                    detail=f"Serial-tracked item '{item.name}' requires a whole-number quantity.",
                )
            bals = (
                db.query(InvStockBalance)
                .filter(
                    InvStockBalance.item_id == ln.item_id,
                    InvStockBalance.qty >= 1,
                    InvStockBalance.serial_no != "",
                )
                .order_by(InvStockBalance.id.asc())
                .limit(needed)
                .all()
            )
            if len(bals) < needed:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient serialized stock for '{item.name}': need {needed}, available {len(bals)}.",
                )
            for b in bals:
                inventory_service.apply_delta(
                    db,
                    item_id=ln.item_id,
                    store_id=b.store_id,
                    location_id=b.location_id,
                    batch_no=b.batch_no,
                    serial_no=b.serial_no,
                    expiry_date=b.expiry_date,
                    delta_qty=-1,
                    in_cost=None,
                    move_type=InvMoveType.ISSUE,
                    document_no=q.quote_no,
                    source_doc_type="sales_quotation",
                    source_doc_id=q.id,
                    created_by_id=user_id,
                )
                s_rec = (
                    db.query(InvSerial)
                    .filter(InvSerial.item_id == ln.item_id, InvSerial.serial_no == b.serial_no)
                    .first()
                )
                if s_rec:
                    s_rec.status = InvSerialStatus.SOLD
                    s_rec.sales_order_id = q.id
            continue
        # Prefer a stock balance that actually holds stock for this item, else fall back to default location
        bal = (
            db.query(InvStockBalance)
            .filter(InvStockBalance.item_id == ln.item_id, InvStockBalance.qty > 0)
            .order_by(InvStockBalance.qty.desc(), InvStockBalance.id.asc())
            .first()
        )
        if bal:
            store_id = bal.store_id
            location_id = bal.location_id
            batch_no = bal.batch_no
            serial_no = bal.serial_no
            expiry_date = bal.expiry_date
        else:
            if not default_loc:
                raise HTTPException(
                    status_code=400,
                    detail="Cannot deduct stock: no active Inventory Location configured.",
                )
            store_id = default_loc.store_id
            location_id = default_loc.id
            batch_no = ""
            serial_no = ""
            expiry_date = None

        inventory_service.apply_delta(
            db,
            item_id=ln.item_id,
            store_id=store_id,
            location_id=location_id,
            batch_no=batch_no,
            serial_no=serial_no,
            expiry_date=expiry_date,
            delta_qty=-float(ln.qty),
            in_cost=None,
            move_type=InvMoveType.ISSUE,
            document_no=q.quote_no,
            source_doc_type="sales_quotation",
            source_doc_id=q.id,
            created_by_id=user_id,
        )


# ---------------------------------------------------------------------------
# Sales Templates (Combo Items & Pricings)
# ---------------------------------------------------------------------------


@router.get("/templates", response_model=list[SalesTemplateOut])
def list_templates(
    active_only: bool = Query(False),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "sales_invoice")),
):
    query = db.query(SalesTemplate).options(selectinload(SalesTemplate.lines))
    if active_only:
        query = query.filter(SalesTemplate.is_active.is_(True))
    return query.order_by(SalesTemplate.name.asc()).all()


@router.post("/templates", response_model=SalesTemplateOut, status_code=status.HTTP_201_CREATED)
def create_template(
    payload: SalesTemplateCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "sales_configuration")),
):
    name = payload.name.strip()
    if db.query(SalesTemplate).filter(SalesTemplate.name == name).first():
        raise HTTPException(status_code=409, detail="Template with this name already exists")

    tmpl = SalesTemplate(name=name, description=payload.description, is_active=payload.is_active)
    for ln in payload.lines:
        resolved = _resolve_line_fields(db, ln)
        tmpl.lines.append(
            SalesTemplateLine(
                item_id=resolved["item_id"],
                product_name=resolved["product_name"],
                qty=resolved["qty"],
                unit_id=resolved["unit_id"],
                unit_name=resolved["unit_name"],
                unit_price=resolved["unit_price"],
                tax_rate_id=resolved["tax_rate_id"],
                tax_pct=resolved["tax_pct"],
            )
        )
    db.add(tmpl)
    db.commit()
    db.refresh(tmpl)
    return tmpl


@router.patch("/templates/{template_id}", response_model=SalesTemplateOut)
def update_template(
    template_id: int,
    payload: SalesTemplateUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "sales_configuration")),
):
    tmpl = db.query(SalesTemplate).options(selectinload(SalesTemplate.lines)).filter(SalesTemplate.id == template_id).first()
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")

    if payload.name is not None:
        name = payload.name.strip()
        dup = db.query(SalesTemplate).filter(SalesTemplate.name == name, SalesTemplate.id != template_id).first()
        if dup:
            raise HTTPException(status_code=409, detail="Template with this name already exists")
        tmpl.name = name
    if payload.description is not None:
        tmpl.description = payload.description
    if payload.is_active is not None:
        tmpl.is_active = payload.is_active
    if payload.lines is not None:
        tmpl.lines.clear()
        for ln in payload.lines:
            resolved = _resolve_line_fields(db, ln)
            tmpl.lines.append(
                SalesTemplateLine(
                    item_id=resolved["item_id"],
                    product_name=resolved["product_name"],
                    qty=resolved["qty"],
                    unit_id=resolved["unit_id"],
                    unit_name=resolved["unit_name"],
                    unit_price=resolved["unit_price"],
                    tax_rate_id=resolved["tax_rate_id"],
                    tax_pct=resolved["tax_pct"],
                )
            )
    db.commit()
    db.refresh(tmpl)
    return tmpl


@router.delete("/templates/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_template(
    template_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "sales_configuration")),
):
    tmpl = db.query(SalesTemplate).filter(SalesTemplate.id == template_id).first()
    if not tmpl:
        raise HTTPException(status_code=404, detail="Template not found")
    db.delete(tmpl)
    db.commit()
    return None


# ---------------------------------------------------------------------------
# Sales Quotations
# ---------------------------------------------------------------------------


@router.get("/quotations", response_model=list[SalesQuotationOut])
def list_quotations(
    q: Optional[str] = Query(None),
    status_filter: Optional[SalesQuoteStatus] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "sales_invoice")),
):
    query = db.query(SalesQuotation).options(
        selectinload(SalesQuotation.lines),
        selectinload(SalesQuotation.template),
        selectinload(SalesQuotation.finance_company),
    )
    if status_filter:
        query = query.filter(SalesQuotation.status == status_filter)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                SalesQuotation.quote_no.ilike(term),
                SalesQuotation.order_no.ilike(term),
                SalesQuotation.invoice_no.ilike(term),
                SalesQuotation.customer_name.ilike(term),
                SalesQuotation.customer_phone.ilike(term),
                SalesQuotation.vehicle_number.ilike(term),
                SalesQuotation.chassis_number.ilike(term),
                SalesQuotation.do_number.ilike(term),
            )
        )
    rows = query.order_by(SalesQuotation.id.desc()).all()
    return [_to_quote_out(r) for r in rows]


@router.post("/quotations", response_model=SalesQuotationOut, status_code=status.HTTP_201_CREATED)
def create_quotation(
    payload: SalesQuotationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "sales_invoice")),
):
    q_date = payload.quote_date or date.today()
    exp_date = payload.expiry_date or (q_date + timedelta(days=5))
    if exp_date < q_date:
        raise HTTPException(status_code=400, detail="Expiry date cannot be earlier than quote date")

    fc_name: Optional[str] = None
    if payload.finance_company_id is not None:
        fc = db.query(FinanceCompany).filter(FinanceCompany.id == payload.finance_company_id).first()
        if not fc:
            raise HTTPException(status_code=400, detail="Selected Finance Company not found")
        fc_name = fc.name

    tmpl_name: Optional[str] = None
    if payload.template_id is not None:
        tmpl = db.query(SalesTemplate).filter(SalesTemplate.id == payload.template_id).first()
        if not tmpl:
            raise HTTPException(status_code=400, detail="Selected Template not found")
        tmpl_name = tmpl.name

    quote_no = _next_quote_no(db)
    obj = SalesQuotation(
        quote_no=quote_no,
        status=SalesQuoteStatus.DRAFT,
        customer_id=payload.customer_id,
        customer_name=payload.customer_name.strip(),
        customer_address=payload.customer_address,
        city=payload.city,
        pin_code=payload.pin_code,
        customer_phone=payload.customer_phone,
        template_id=payload.template_id,
        template_name=tmpl_name,
        quote_date=q_date,
        expiry_date=exp_date,
        finance_company_id=payload.finance_company_id,
        finance_company_name=fc_name,
        vehicle_number=payload.vehicle_number,
        chassis_number=payload.chassis_number,
        vehicle_year=payload.vehicle_year,
        do_number=payload.do_number,
        down_payment=float(payload.down_payment or 0.0),
        notes=payload.notes,
        created_by_id=user.id,
    )

    subtotal = 0.0
    tax_total = 0.0
    for ln in payload.lines:
        resolved = _resolve_line_fields(db, ln)
        line_sub = round(resolved["qty"] * resolved["unit_price"], 2)
        subtotal += line_sub
        tax_total += resolved["tax_amount"]
        obj.lines.append(
            SalesQuotationLine(
                item_id=resolved["item_id"],
                product_name=resolved["product_name"],
                qty=resolved["qty"],
                unit_id=resolved["unit_id"],
                unit_name=resolved["unit_name"],
                unit_price=resolved["unit_price"],
                tax_rate_id=resolved["tax_rate_id"],
                tax_pct=resolved["tax_pct"],
                tax_amount=resolved["tax_amount"],
                line_total=resolved["line_total"],
            )
        )

    grand_total = round(subtotal + tax_total, 2)
    obj.subtotal = round(subtotal, 2)
    obj.tax_total = round(tax_total, 2)
    obj.grand_total = grand_total
    obj.balance_by_finance = (
        round(float(payload.balance_by_finance), 2)
        if payload.balance_by_finance is not None
        else round(max(0.0, grand_total - float(obj.down_payment or 0.0)), 2)
    )

    db.add(obj)
    sync_customer_from_sale(db, obj)
    db.commit()
    db.refresh(obj)
    return _to_quote_out(obj)


@router.get("/quotations/{quotation_id}", response_model=SalesQuotationOut)
def get_quotation(
    quotation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "sales_invoice")),
):
    obj = (
        db.query(SalesQuotation)
        .options(
            selectinload(SalesQuotation.lines),
            selectinload(SalesQuotation.template),
            selectinload(SalesQuotation.finance_company),
        )
        .filter(SalesQuotation.id == quotation_id)
        .first()
    )
    if not obj:
        raise HTTPException(status_code=404, detail="Quotation not found")
    return _to_quote_out(obj)


@router.patch("/quotations/{quotation_id}", response_model=SalesQuotationOut)
def update_quotation(
    quotation_id: int,
    payload: SalesQuotationUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "sales_invoice")),
):
    obj = (
        db.query(SalesQuotation)
        .options(selectinload(SalesQuotation.lines))
        .filter(SalesQuotation.id == quotation_id)
        .first()
    )
    if not obj:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if obj.status not in (SalesQuoteStatus.DRAFT, SalesQuoteStatus.SENT):
        raise HTTPException(status_code=400, detail="Confirmed, invoiced, or cancelled quotations cannot be edited")

    data = payload.model_dump(exclude_unset=True)
    lines_in = data.pop("lines", None)
    explicit_balance = "balance_by_finance" in data

    for field, val in data.items():
        setattr(obj, field, val.strip() if isinstance(val, str) else val)

    if "template_id" in data:
        if obj.template_id is not None:
            tmpl = db.query(SalesTemplate).filter(SalesTemplate.id == obj.template_id).first()
            obj.template_name = tmpl.name if tmpl else None
        else:
            obj.template_name = None

    if "finance_company_id" in data:
        if obj.finance_company_id is not None:
            fc = db.query(FinanceCompany).filter(FinanceCompany.id == obj.finance_company_id).first()
            obj.finance_company_name = fc.name if fc else None
        else:
            obj.finance_company_name = None

    if obj.expiry_date < obj.quote_date:
        raise HTTPException(status_code=400, detail="Expiry date cannot be earlier than quote date")

    if lines_in is not None:
        existing_snapshots = {
            (old.item_id, old.product_name): old
            for old in obj.lines
            if old.item_id is not None
        }
        obj.lines.clear()
        subtotal = 0.0
        tax_total = 0.0
        for ln_dict in lines_in:
            ln = SalesQuotationLineIn(**ln_dict)
            snap = existing_snapshots.get((ln.item_id, ln.product_name.strip())) if ln.item_id else None
            if snap is not None:
                # Preserve the historical snapshot from when this line was created
                ln.product_name = snap.product_name
                ln.unit_id = snap.unit_id
                ln.unit_name = snap.unit_name
                ln.unit_price = float(snap.unit_price)
                ln.tax_rate_id = snap.tax_rate_id
                ln.tax_pct = float(snap.tax_pct)
                resolved = _resolve_line_fields(db, ln, from_master=False)
            else:
                resolved = _resolve_line_fields(db, ln, from_master=True)
            line_sub = round(resolved["qty"] * resolved["unit_price"], 2)
            subtotal += line_sub
            tax_total += resolved["tax_amount"]
            obj.lines.append(
                SalesQuotationLine(
                    item_id=resolved["item_id"],
                    product_name=resolved["product_name"],
                    qty=resolved["qty"],
                    unit_id=resolved["unit_id"],
                    unit_name=resolved["unit_name"],
                    unit_price=resolved["unit_price"],
                    tax_rate_id=resolved["tax_rate_id"],
                    tax_pct=resolved["tax_pct"],
                    tax_amount=resolved["tax_amount"],
                    line_total=resolved["line_total"],
                )
            )
        obj.subtotal = round(subtotal, 2)
        obj.tax_total = round(tax_total, 2)
        obj.grand_total = round(subtotal + tax_total, 2)

    if not explicit_balance:
        obj.balance_by_finance = round(max(0.0, float(obj.grand_total or 0) - float(obj.down_payment or 0)), 2)

    sync_customer_from_sale(db, obj)
    db.commit()
    db.refresh(obj)
    return _to_quote_out(obj)


def _create_sales_indent_for_quotation(db: Session, q: SalesQuotation, user_id: int) -> None:
    """Create a single Inventory Indent (InvIssue) for Goods lines when a Sales Order is confirmed."""
    from app.services.document_numbering import generate_next_document_number

    existing = (
        db.query(InvIssue)
        .filter(
            InvIssue.sales_quotation_id == q.id,
            InvIssue.status != InvDocStatus.CANCELLED,
        )
        .first()
    )
    if existing:
        return

    goods_lines = []
    for ln in q.lines:
        if ln.item_id is None or float(ln.qty or 0) <= 0:
            continue
        item = db.get(InvItem, ln.item_id)
        if item and not item.is_active:
            active_match = (
                db.query(InvItem)
                .filter(InvItem.is_active.is_(True), InvItem.name.ilike(item.name))
                .order_by(InvItem.id.desc())
                .first()
            )
            if not active_match:
                raise HTTPException(
                    status_code=400,
                    detail=f"Item '{item.name}' ({item.sku}) is inactive and has no active replacement in Stock Catalogue.",
                )
            ln.item_id = active_match.id
            item = active_match
        if item and (item.item_type or "").upper() == "SERVICE":
            continue
        goods_lines.append(ln)

    if not goods_lines:
        return

    default_loc = (
        db.query(InvLocation)
        .filter(InvLocation.is_active.is_(True))
        .order_by(InvLocation.is_default.desc(), InvLocation.id.asc())
        .first()
    )
    if not default_loc:
        raise HTTPException(
            status_code=400,
            detail="Cannot create store indent: no active Inventory Location configured.",
        )

    issue_number = generate_next_document_number(
        db, "parts_issue", default_prefix="IS-", default_padding=4
    )
    issue = InvIssue(
        issue_number=issue_number,
        complaint_id=None,
        sales_quotation_id=q.id,
        status=InvDocStatus.PENDING_APPROVAL,
        issue_date=date.today(),
        issued_by_id=user_id,
        notes=f"Sales Order {q.order_no or q.quote_no}",
    )
    db.add(issue)
    db.flush()

    for ln in goods_lines:
        db.add(
            InvIssueLine(
                issue_id=issue.id,
                sales_quotation_line_id=ln.id,
                item_id=ln.item_id,
                qty=float(ln.qty),
                store_id=default_loc.store_id,
                location_id=default_loc.id,
            )
        )


@router.post("/quotations/{quotation_id}/status", response_model=SalesQuotationOut)
def update_quotation_status(
    quotation_id: int,
    payload: SalesQuotationStatusUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "sales_invoice")),
):
    obj = (
        db.query(SalesQuotation)
        .options(selectinload(SalesQuotation.lines))
        .filter(SalesQuotation.id == quotation_id)
        .first()
    )
    if not obj:
        raise HTTPException(status_code=404, detail="Quotation not found")

    target = payload.status
    if obj.status == SalesQuoteStatus.CANCELLED:
        raise HTTPException(status_code=400, detail="Cancelled quotation cannot change status")
    if target == SalesQuoteStatus.CONFIRMED:
        if not obj.order_no:
            obj.order_no = _next_order_no(db)
        if not obj.confirmed_at:
            obj.confirmed_by_id = user.id
            obj.confirmed_at = _now()
        _create_sales_indent_for_quotation(db, obj, user.id)
    elif target == SalesQuoteStatus.INVOICED:
        for ln in obj.lines:
            if not ln.item_id or float(ln.qty or 0) <= 0:
                continue
            item = db.get(InvItem, ln.item_id)
            if item and item.tracking_mode == "BY_SERIAL_NUMBER":
                needed = int(round(float(ln.qty or 0)))
                issued_serials = [
                    s.strip() for s in (ln.serial_numbers or "").split(",") if s and s.strip()
                ]
                if len(issued_serials) < needed:
                    raise HTTPException(
                        status_code=400,
                        detail=(
                            f"Serial number(s) for '{item.name}' must be issued by Inventory "
                            f"(need {needed}, issued {len(issued_serials)}) before creating Tax Invoice."
                        ),
                    )
        if not obj.invoice_no:
            obj.invoice_no = _next_invoice_no(db)

    obj.status = target
    sync_customer_from_sale(db, obj)
    db.commit()
    db.refresh(obj)
    return _to_quote_out(obj)


@router.post("/quotations/{quotation_id}/ensure-number", response_model=SalesQuotationOut)
def ensure_quotation_stage_number(
    quotation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "sales_invoice")),
):
    """Ensure a CONFIRMED or INVOICED quotation has its stage-specific order_no / invoice_no."""
    obj = (
        db.query(SalesQuotation)
        .options(selectinload(SalesQuotation.lines))
        .filter(SalesQuotation.id == quotation_id)
        .first()
    )
    if not obj:
        raise HTTPException(status_code=404, detail="Quotation not found")

    changed = False
    if obj.status == SalesQuoteStatus.CONFIRMED and not obj.order_no:
        obj.order_no = _next_order_no(db)
        changed = True
    elif obj.status == SalesQuoteStatus.INVOICED and not obj.invoice_no:
        obj.invoice_no = _next_invoice_no(db)
        changed = True

    if changed:
        db.commit()
        db.refresh(obj)
    return _to_quote_out(obj)


@router.delete("/quotations/{quotation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_quotation(
    quotation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "sales_invoice")),
):
    obj = db.query(SalesQuotation).filter(SalesQuotation.id == quotation_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Quotation not found")
    if obj.status in (SalesQuoteStatus.CONFIRMED, SalesQuoteStatus.INVOICED):
        raise HTTPException(status_code=400, detail="Confirmed or invoiced quotations cannot be deleted")
    db.delete(obj)
    db.commit()
    return None
