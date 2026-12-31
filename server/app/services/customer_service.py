from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.customer import CustomerMaster, CustomerVehicle
from app.models.document_sequence import DocumentSequence
from app.models.sales import SalesQuotation


def next_customer_code(db: Session) -> str:
    seq = db.query(DocumentSequence).filter(DocumentSequence.document_type == "CUSTOMER_MASTER").first()
    if not seq:
        seq = DocumentSequence(
            document_type="CUSTOMER_MASTER",
            name="Customer Master",
            description="Auto-generated Customer Master code",
            prefix="CUST-",
            padding=4,
            next_number=1,
            suffix="",
            is_active=True,
        )
        db.add(seq)
        db.flush()
    num_str = str(seq.next_number).zfill(seq.padding or 4)
    code = f"{seq.prefix or ''}{num_str}{seq.suffix or ''}"
    seq.next_number += 1
    db.add(seq)
    return code


def _clean(val: Optional[str]) -> Optional[str]:
    if val is None:
        return None
    s = val.strip()
    return s if s else None


def upsert_customer_vehicle(
    db: Session,
    customer: CustomerMaster,
    vehicle_number: Optional[str],
    chassis_number: Optional[str],
    vehicle_year: Optional[str],
) -> None:
    v_no = _clean(vehicle_number)
    c_no = _clean(chassis_number)
    v_yr = _clean(vehicle_year)
    if not v_no and not c_no:
        return

    existing = None
    for v in customer.vehicles:
        if c_no and v.chassis_number and v.chassis_number.strip().lower() == c_no.lower():
            existing = v
            break
        if v_no and v.vehicle_number and v.vehicle_number.strip().lower() == v_no.lower():
            existing = v
            break

    if existing:
        if v_no:
            existing.vehicle_number = v_no
        if c_no:
            existing.chassis_number = c_no
        if v_yr:
            existing.vehicle_year = v_yr
    else:
        customer.vehicles.append(
            CustomerVehicle(
                vehicle_number=v_no,
                chassis_number=c_no,
                vehicle_year=v_yr,
            )
        )


def sync_customer_from_sale(db: Session, q: SalesQuotation) -> CustomerMaster:
    """Automatically create or update CustomerMaster and CustomerVehicle from a Sales record."""
    name = (q.customer_name or "").strip()
    phone = _clean(q.customer_phone)

    customer: Optional[CustomerMaster] = None
    if q.customer_id:
        customer = db.query(CustomerMaster).filter(CustomerMaster.id == q.customer_id).first()

    if not customer and phone:
        customer = (
            db.query(CustomerMaster)
            .filter(func.lower(CustomerMaster.phone_number) == phone.lower())
            .first()
        )

    if not customer and name:
        customer = (
            db.query(CustomerMaster)
            .filter(func.lower(CustomerMaster.customer_name) == name.lower())
            .first()
        )

    if not customer:
        customer = CustomerMaster(
            customer_code=next_customer_code(db),
            customer_name=name or "Unnamed Customer",
            phone_number=phone,
            address=_clean(q.customer_address),
            city=_clean(q.city),
            pin_code=_clean(q.pin_code),
            vehicle_number=_clean(q.vehicle_number),
            chassis_number=_clean(q.chassis_number),
            vehicle_year=_clean(q.vehicle_year),
            latest_invoice_no=_clean(q.invoice_no),
            is_active=True,
        )
        db.add(customer)
        db.flush()
    else:
        if name:
            customer.customer_name = name
        if phone:
            customer.phone_number = phone
        if _clean(q.customer_address):
            customer.address = _clean(q.customer_address)
        if _clean(q.city):
            customer.city = _clean(q.city)
        if _clean(q.pin_code):
            customer.pin_code = _clean(q.pin_code)
        if _clean(q.vehicle_number):
            customer.vehicle_number = _clean(q.vehicle_number)
        if _clean(q.chassis_number):
            customer.chassis_number = _clean(q.chassis_number)
        if _clean(q.vehicle_year):
            customer.vehicle_year = _clean(q.vehicle_year)
        if _clean(q.invoice_no):
            customer.latest_invoice_no = _clean(q.invoice_no)
        customer.is_active = True

    upsert_customer_vehicle(db, customer, q.vehicle_number, q.chassis_number, q.vehicle_year)
    db.flush()
    q.customer_id = customer.id
    return customer


def backfill_customers_from_sales(db: Session) -> int:
    """Sync all existing sales_quotations into CustomerMaster."""
    rows = db.query(SalesQuotation).order_by(SalesQuotation.id.asc()).all()
    count = 0
    for q in rows:
        sync_customer_from_sale(db, q)
        count += 1
    db.commit()
    return count
