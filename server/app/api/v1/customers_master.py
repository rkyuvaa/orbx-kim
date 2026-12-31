from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, selectinload

from app.core.deps import require_permission
from app.db.session import get_db
from app.models.customer import CustomerMaster
from app.models.kit_installation import KitInstallationRecord
from app.models.sales import SalesQuotation
from app.models.user import User
from app.models.vehicle_service import VSComplaint, VSVehicle
from app.schemas.customer_master import (
    CustomerInstallationSummary,
    CustomerMasterCreate,
    CustomerMasterDetailOut,
    CustomerMasterOut,
    CustomerMasterUpdate,
    CustomerSaleSummary,
    CustomerServiceHistorySummary,
)
from app.services.customer_service import (
    backfill_customers_from_sales,
    next_customer_code,
    upsert_customer_vehicle,
)

router = APIRouter(prefix="/customer-masters", tags=["customer-masters"])


def _collect_linked_records(db: Session, c: CustomerMaster):
    veh_nos = {v.vehicle_number.strip().lower() for v in c.vehicles if v.vehicle_number}
    if c.vehicle_number:
        veh_nos.add(c.vehicle_number.strip().lower())
    chas_nos = {v.chassis_number.strip().lower() for v in c.vehicles if v.chassis_number}
    if c.chassis_number:
        chas_nos.add(c.chassis_number.strip().lower())
    phone = c.phone_number.strip().lower() if c.phone_number else None

    # 1. Sales / Invoices
    sales_conds = [SalesQuotation.customer_id == c.id]
    if veh_nos:
        sales_conds.append(func.lower(SalesQuotation.vehicle_number).in_(veh_nos))
    if chas_nos:
        sales_conds.append(func.lower(SalesQuotation.chassis_number).in_(chas_nos))
    if phone:
        sales_conds.append(func.lower(SalesQuotation.customer_phone) == phone)

    sales_rows = (
        db.query(SalesQuotation)
        .filter(or_(*sales_conds))
        .order_by(SalesQuotation.id.desc())
        .all()
    )
    sales_ids = {s.id for s in sales_rows}
    inv_nos = {s.invoice_no for s in sales_rows if s.invoice_no}

    # 2. KIT Installations
    kit_conds = []
    if sales_ids:
        kit_conds.append(KitInstallationRecord.sales_order_id.in_(sales_ids))
    if inv_nos:
        kit_conds.append(KitInstallationRecord.invoice_number.in_(inv_nos))
    if veh_nos:
        kit_conds.append(func.lower(KitInstallationRecord.vehicle_number).in_(veh_nos))
    if chas_nos:
        kit_conds.append(func.lower(KitInstallationRecord.chassis_number).in_(chas_nos))
    if phone:
        kit_conds.append(func.lower(KitInstallationRecord.contact_number) == phone)

    kit_rows = (
        db.query(KitInstallationRecord)
        .filter(or_(*kit_conds))
        .order_by(KitInstallationRecord.id.desc())
        .all()
        if kit_conds
        else []
    )

    # 3. Vehicle Service History (VSComplaint)
    vs_vehicle_ids: set[int] = set()
    v_conds = []
    if veh_nos:
        v_conds.append(func.lower(VSVehicle.vehicle_number).in_(veh_nos))
    if chas_nos:
        v_conds.append(func.lower(VSVehicle.chassis_number).in_(chas_nos))
    if v_conds:
        vs_vehicle_ids = {row[0] for row in db.query(VSVehicle.id).filter(or_(*v_conds)).all()}

    vs_conds = []
    if vs_vehicle_ids:
        vs_conds.append(VSComplaint.vehicle_id.in_(vs_vehicle_ids))
    if phone:
        vs_conds.append(func.lower(VSComplaint.reported_phone) == phone)

    vs_rows = (
        db.query(VSComplaint)
        .options(selectinload(VSComplaint.vehicle))
        .filter(or_(*vs_conds))
        .order_by(VSComplaint.id.desc())
        .all()
        if vs_conds
        else []
    )

    return sales_rows, kit_rows, vs_rows


def _to_out(db: Session, c: CustomerMaster) -> CustomerMasterOut:
    sales_rows, kit_rows, vs_rows = _collect_linked_records(db, c)
    invoice_numbers = [s.invoice_no for s in sales_rows if s.invoice_no]
    if not invoice_numbers and c.latest_invoice_no:
        invoice_numbers = [c.latest_invoice_no]
    installation_numbers = [k.installation_number for k in kit_rows if k.installation_number]

    return CustomerMasterOut(
        id=c.id,
        customer_code=c.customer_code,
        customer_name=c.customer_name,
        phone_number=c.phone_number,
        address=c.address,
        city=c.city,
        pin_code=c.pin_code,
        vehicle_number=c.vehicle_number,
        chassis_number=c.chassis_number,
        vehicle_year=c.vehicle_year,
        latest_invoice_no=c.latest_invoice_no or (invoice_numbers[0] if invoice_numbers else None),
        is_active=bool(c.is_active),
        vehicles=c.vehicles,
        invoice_numbers=invoice_numbers,
        installation_numbers=installation_numbers,
        service_count=len(vs_rows),
        created_at=c.created_at,
        updated_at=c.updated_at,
    )


@router.get("", response_model=list[CustomerMasterOut])
def list_customer_masters(
    q: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "sales_invoice")),
):
    query = db.query(CustomerMaster).options(selectinload(CustomerMaster.vehicles)).filter(CustomerMaster.is_active.is_(True))
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                CustomerMaster.customer_code.ilike(term),
                CustomerMaster.customer_name.ilike(term),
                CustomerMaster.phone_number.ilike(term),
                CustomerMaster.city.ilike(term),
                CustomerMaster.vehicle_number.ilike(term),
                CustomerMaster.chassis_number.ilike(term),
                CustomerMaster.latest_invoice_no.ilike(term),
            )
        )
    rows = query.order_by(CustomerMaster.id.desc()).all()
    return [_to_out(db, r) for r in rows]


@router.post("/sync-from-sales", response_model=dict)
def sync_from_sales(
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "sales_invoice")),
):
    synced = backfill_customers_from_sales(db)
    return {"synced": synced}


@router.get("/{customer_id}", response_model=CustomerMasterDetailOut)
def get_customer_master(
    customer_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "sales_invoice")),
):
    c = (
        db.query(CustomerMaster)
        .options(selectinload(CustomerMaster.vehicles))
        .filter(CustomerMaster.id == customer_id)
        .first()
    )
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")

    sales_rows, kit_rows, vs_rows = _collect_linked_records(db, c)
    base = _to_out(db, c)

    return CustomerMasterDetailOut(
        **base.model_dump(),
        invoices=[
            CustomerSaleSummary(
                id=s.id,
                quote_no=s.quote_no,
                order_no=s.order_no,
                invoice_no=s.invoice_no,
                status=s.status.value if hasattr(s.status, "value") else str(s.status),
                quote_date=s.quote_date,
                vehicle_number=s.vehicle_number,
                chassis_number=s.chassis_number,
                grand_total=float(s.grand_total or 0),
            )
            for s in sales_rows
        ],
        installations=[
            CustomerInstallationSummary(
                id=k.id,
                installation_number=k.installation_number,
                status=k.status,
                product_name=k.product_name,
                vehicle_number=k.vehicle_number,
                chassis_number=k.chassis_number,
                invoice_number=k.invoice_number,
                installation_scheduled=k.installation_scheduled,
                installation_completed_on=k.installation_completed_on,
            )
            for k in kit_rows
        ],
        service_history=[
            CustomerServiceHistorySummary(
                id=v.id,
                complaint_no=v.complaint_no,
                status=v.status.value if hasattr(v.status, "value") else str(v.status),
                vehicle_number=v.vehicle.vehicle_number if v.vehicle else None,
                chassis_number=v.vehicle.chassis_number if v.vehicle else None,
                description=v.description,
                created_at=v.created_at,
            )
            for v in vs_rows
        ],
    )


@router.post("", response_model=CustomerMasterOut, status_code=status.HTTP_201_CREATED)
def create_customer_master(
    payload: CustomerMasterCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "sales_invoice")),
):
    c = CustomerMaster(
        customer_code=next_customer_code(db),
        customer_name=payload.customer_name.strip(),
        phone_number=payload.phone_number.strip() if payload.phone_number else None,
        address=payload.address.strip() if payload.address else None,
        city=payload.city.strip() if payload.city else None,
        pin_code=payload.pin_code.strip() if payload.pin_code else None,
        vehicle_number=payload.vehicle_number.strip() if payload.vehicle_number else None,
        chassis_number=payload.chassis_number.strip() if payload.chassis_number else None,
        vehicle_year=payload.vehicle_year.strip() if payload.vehicle_year else None,
        is_active=True,
    )
    db.add(c)
    db.flush()
    upsert_customer_vehicle(db, c, c.vehicle_number, c.chassis_number, c.vehicle_year)
    db.commit()
    db.refresh(c)
    return _to_out(db, c)


@router.patch("/{customer_id}", response_model=CustomerMasterOut)
def update_customer_master(
    customer_id: int,
    payload: CustomerMasterUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "sales_invoice")),
):
    c = (
        db.query(CustomerMaster)
        .options(selectinload(CustomerMaster.vehicles))
        .filter(CustomerMaster.id == customer_id)
        .first()
    )
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")

    data = payload.model_dump(exclude_unset=True)
    for field, val in data.items():
        setattr(c, field, val.strip() if isinstance(val, str) else val)

    upsert_customer_vehicle(db, c, c.vehicle_number, c.chassis_number, c.vehicle_year)
    db.commit()
    db.refresh(c)
    return _to_out(db, c)


@router.delete("/{customer_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_customer_master(
    customer_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "sales_invoice")),
):
    c = db.query(CustomerMaster).filter(CustomerMaster.id == customer_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Customer not found")
    in_use = db.query(SalesQuotation.id).filter(SalesQuotation.customer_id == customer_id).first() is not None
    if in_use:
        c.is_active = False
        db.commit()
        return None
    db.delete(c)
    db.commit()
    return None
