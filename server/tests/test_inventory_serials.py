"""Unit tests for strict BY_SERIAL_NUMBER inventory tracking."""

from datetime import date
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.base import Base
from app.models.inventory import (
    InvDocStatus,
    InvIssue,
    InvIssueLine,
    InvItem,
    InvLocation,
    InvMoveType,
    InvSerial,
    InvSerialStatus,
    InvStore,
)
from app.models.vehicle_service import VSComplaint, VSVehicle
from app.services import inventory_service


@pytest.fixture()
def db_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()
    try:
        yield db
    finally:
        db.close()


def _seed_base(db):
    store = InvStore(name="Main Store", code="MAIN")
    db.add(store)
    db.flush()
    loc1 = InvLocation(store_id=store.id, name="Receiving", code="RCV", is_default=True)
    loc2 = InvLocation(store_id=store.id, name="Pitshop", code="PIT", is_default=False)
    db.add_all([loc1, loc2])
    db.flush()
    item = InvItem(sku="ITEM-SER-1", name="Controller Unit", tracking_mode="BY_SERIAL_NUMBER")
    db.add(item)
    db.flush()
    return store, loc1, loc2, item


def test_serial_required_and_qty_one_enforced(db_session):
    store, loc1, _, item = _seed_base(db_session)

    with pytest.raises(ValueError, match="Serial number is required"):
        inventory_service.apply_delta(
            db_session,
            item_id=item.id,
            store_id=store.id,
            location_id=loc1.id,
            batch_no="",
            serial_no="",
            expiry_date=None,
            delta_qty=1,
            in_cost=100,
            move_type=InvMoveType.RECEIPT,
            document_no="GR-1",
            source_doc_type="gr",
            source_doc_id=1,
            created_by_id=None,
        )

    with pytest.raises(ValueError, match="Qty = 1"):
        inventory_service.apply_delta(
            db_session,
            item_id=item.id,
            store_id=store.id,
            location_id=loc1.id,
            batch_no="",
            serial_no="SN-001",
            expiry_date=None,
            delta_qty=2,
            in_cost=100,
            move_type=InvMoveType.RECEIPT,
            document_no="GR-1",
            source_doc_type="gr",
            source_doc_id=1,
            created_by_id=None,
        )


def test_duplicate_serial_in_stock_rejected(db_session):
    store, loc1, _, item = _seed_base(db_session)

    inventory_service.apply_delta(
        db_session,
        item_id=item.id,
        store_id=store.id,
        location_id=loc1.id,
        batch_no="",
        serial_no="SN-100",
        expiry_date=None,
        delta_qty=1,
        in_cost=500,
        move_type=InvMoveType.RECEIPT,
        document_no="GR-1",
        source_doc_type="gr",
        source_doc_id=1,
        created_by_id=None,
    )

    with pytest.raises(ValueError, match="already in stock"):
        inventory_service.apply_delta(
            db_session,
            item_id=item.id,
            store_id=store.id,
            location_id=loc1.id,
            batch_no="",
            serial_no="SN-100",
            expiry_date=None,
            delta_qty=1,
            in_cost=500,
            move_type=InvMoveType.RECEIPT,
            document_no="GR-2",
            source_doc_type="gr",
            source_doc_id=2,
            created_by_id=None,
        )


def test_transfer_and_issue_lifecycle(db_session):
    store, loc1, loc2, item = _seed_base(db_session)

    for sn in ("SN-A1", "SN-A2"):
        inventory_service.apply_delta(
            db_session,
            item_id=item.id,
            store_id=store.id,
            location_id=loc1.id,
            batch_no="",
            serial_no=sn,
            expiry_date=None,
            delta_qty=1,
            in_cost=250,
            move_type=InvMoveType.RECEIPT,
            document_no="GR-1",
            source_doc_type="gr",
            source_doc_id=1,
            created_by_id=None,
        )

    # Transfer SN-A1 from loc1 to loc2
    inventory_service.apply_delta(
        db_session,
        item_id=item.id,
        store_id=store.id,
        location_id=loc1.id,
        batch_no="",
        serial_no="SN-A1",
        expiry_date=None,
        delta_qty=-1,
        in_cost=None,
        move_type=InvMoveType.TRANSFER_OUT,
        document_no="TR-1",
        source_doc_type="transfer",
        source_doc_id=1,
        created_by_id=None,
    )
    inventory_service.apply_delta(
        db_session,
        item_id=item.id,
        store_id=store.id,
        location_id=loc2.id,
        batch_no="",
        serial_no="SN-A1",
        expiry_date=None,
        delta_qty=1,
        in_cost=250,
        move_type=InvMoveType.TRANSFER_IN,
        document_no="TR-1",
        source_doc_type="transfer",
        source_doc_id=1,
        created_by_id=None,
    )

    s1 = db_session.query(InvSerial).filter(InvSerial.serial_no == "SN-A1").one()
    assert s1.status == InvSerialStatus.IN_STOCK
    assert s1.location_id == loc2.id

    # Issue SN-A2 to a work order via post_issue_lines
    veh = VSVehicle(vehicle_number="KA01AB1234", owner_name="Test", owner_phone="9999999999", qr_token="qr-1")
    db_session.add(veh)
    db_session.flush()
    comp = VSComplaint(
        complaint_no="WO-001",
        vehicle_id=veh.id,
        reported_by="Tech",
        reported_phone="9999999999",
        description="Test issue",
    )
    db_session.add(comp)
    db_session.flush()

    issue = InvIssue(
        issue_number="IS-1",
        complaint_id=comp.id,
        vehicle_id=veh.id,
        issue_date=date(2026, 12, 28),
        status=InvDocStatus.PENDING_APPROVAL,
    )
    db_session.add(issue)
    db_session.flush()
    line = InvIssueLine(issue_id=issue.id, item_id=item.id, qty=1)
    db_session.add(line)
    db_session.flush()

    inventory_service.post_issue_lines(
        db_session,
        issue,
        user_id=None,
        line_ids=[line.id],
        store_id=store.id,
        location_id=loc1.id,
        serial_numbers={line.id: ["SN-A2"]},
    )

    s2 = db_session.query(InvSerial).filter(InvSerial.serial_no == "SN-A2").one()
    assert s2.status == InvSerialStatus.ISSUED_TO_JOB
    assert s2.complaint_id == comp.id
    assert line.is_done is True
    assert line.serial_no == "SN-A2"
