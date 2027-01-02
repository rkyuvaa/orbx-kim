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


def test_sales_order_indent_serialized_issue_and_invoice_gate(db_session):
    from fastapi import HTTPException
    from app.models.sales import SalesQuotation, SalesQuotationLine, SalesQuoteStatus
    from app.api.v1.sales import _create_sales_indent_for_quotation, update_quotation_status
    from app.schemas.sales import SalesQuotationStatusUpdate

    store, loc1, _, item = _seed_base(db_session)
    for sn in ("SN-S1", "SN-S2"):
        inventory_service.apply_delta(
            db_session,
            item_id=item.id,
            store_id=store.id,
            location_id=loc1.id,
            batch_no="",
            serial_no=sn,
            expiry_date=None,
            delta_qty=1,
            in_cost=1000,
            move_type=InvMoveType.RECEIPT,
            document_no="GR-S1",
            source_doc_type="gr",
            source_doc_id=10,
            created_by_id=None,
        )

    sq = SalesQuotation(
        quote_no="QT-001",
        order_no="SO-001",
        status=SalesQuoteStatus.CONFIRMED,
        customer_name="Acme Motors",
        quote_date=date(2026, 12, 28),
        expiry_date=date(2027, 1, 28),
    )
    db_session.add(sq)
    db_session.flush()
    sq_line = SalesQuotationLine(
        quotation_id=sq.id,
        item_id=item.id,
        product_name=item.name,
        qty=2,
        unit_price=1500,
    )
    db_session.add(sq_line)
    db_session.flush()

    _create_sales_indent_for_quotation(db_session, sq, user_id=1)
    indent = db_session.query(InvIssue).filter(InvIssue.sales_quotation_id == sq.id).one()
    assert indent.status == InvDocStatus.PENDING_APPROVAL
    assert len(indent.lines) == 1
    assert indent.lines[0].sales_quotation_line_id == sq_line.id

    # Strict gate: cannot move to INVOICED before Inventory issues serials
    with pytest.raises(HTTPException) as exc:
        update_quotation_status(
            sq.id,
            SalesQuotationStatusUpdate(status=SalesQuoteStatus.INVOICED),
            db=db_session,
            user=type("U", (), {"id": 1})(),
        )
    assert exc.value.status_code == 400
    assert "must be issued by Inventory" in exc.value.detail

    # Inventory marks indent done with 2 serials
    inventory_service.post_issue_lines(
        db_session,
        indent,
        user_id=1,
        line_ids=[indent.lines[0].id],
        store_id=store.id,
        location_id=loc1.id,
        serial_numbers={indent.lines[0].id: ["SN-S1", "SN-S2"]},
    )
    db_session.refresh(sq_line)
    db_session.refresh(sq)
    assert sq_line.serial_numbers == "SN-S1, SN-S2"
    assert sq.stock_deducted is True

    for sn in ("SN-S1", "SN-S2"):
        s_rec = db_session.query(InvSerial).filter(InvSerial.serial_no == sn).one()
        assert s_rec.status == InvSerialStatus.SOLD
        assert s_rec.sales_order_id == sq.id

    # Now Tax Invoice succeeds
    res = update_quotation_status(
        sq.id,
        SalesQuotationStatusUpdate(status=SalesQuoteStatus.INVOICED),
        db=db_session,
        user=type("U", (), {"id": 1})(),
    )
    assert res.status == SalesQuoteStatus.INVOICED
    assert res.invoice_no is not None


def test_partial_issue_keeps_pending_until_all_lines_done(db_session):
    store, loc1, _, ser_item = _seed_base(db_session)
    qty_item = InvItem(sku="ITEM-QTY-1", name="Bolts", tracking_mode="BY_QUANTITY")
    db_session.add(qty_item)
    db_session.flush()

    inventory_service.apply_delta(
        db_session,
        item_id=ser_item.id,
        store_id=store.id,
        location_id=loc1.id,
        batch_no="",
        serial_no="SN-P1",
        expiry_date=None,
        delta_qty=1,
        in_cost=500,
        move_type=InvMoveType.RECEIPT,
        document_no="GR-P1",
        source_doc_type="gr",
        source_doc_id=20,
        created_by_id=None,
    )
    inventory_service.apply_delta(
        db_session,
        item_id=qty_item.id,
        store_id=store.id,
        location_id=loc1.id,
        batch_no="",
        serial_no="",
        expiry_date=None,
        delta_qty=10,
        in_cost=5,
        move_type=InvMoveType.RECEIPT,
        document_no="GR-P1",
        source_doc_type="gr",
        source_doc_id=20,
        created_by_id=None,
    )

    issue = InvIssue(
        issue_number="IS-PART-1",
        complaint_id=None,
        issue_date=date(2026, 12, 28),
        status=InvDocStatus.PENDING_APPROVAL,
    )
    db_session.add(issue)
    db_session.flush()
    l1 = InvIssueLine(issue_id=issue.id, item_id=ser_item.id, qty=1)
    l2 = InvIssueLine(issue_id=issue.id, item_id=qty_item.id, qty=4)
    db_session.add_all([l1, l2])
    db_session.flush()

    # Acknowledge only line 1
    inventory_service.post_issue_lines(
        db_session,
        issue,
        user_id=1,
        line_ids=[l1.id],
        store_id=store.id,
        location_id=loc1.id,
        serial_numbers={l1.id: ["SN-P1"]},
    )
    assert l1.is_done is True
    assert l2.is_done is False
    assert issue.status == InvDocStatus.PENDING_APPROVAL

    # Acknowledge remaining line 2
    inventory_service.post_issue_lines(
        db_session,
        issue,
        user_id=1,
        line_ids=[l2.id],
        store_id=store.id,
        location_id=loc1.id,
    )
    assert l2.is_done is True
    assert issue.status == InvDocStatus.APPROVED


def test_sales_quotation_preserves_master_snapshot_on_later_master_changes(db_session):
    from app.models.inventory import InvUnit
    from app.models.sales import SalesQuotation, SalesQuotationLine, SalesQuoteStatus
    from app.api.v1.sales import _resolve_line_fields, update_quotation
    from app.schemas.sales import SalesQuotationLineIn, SalesQuotationUpdate

    unit = InvUnit(name="Nos", code="NOS")
    db_session.add(unit)
    db_session.flush()

    item = InvItem(
        sku="ITEM-SNAP-1",
        name="Kit A",
        unit_id=unit.id,
        sales_price=1000.0,
        sales_tax_pct=18.0,
    )
    db_session.add(item)
    db_session.flush()

    resolved = _resolve_line_fields(
        db_session,
        SalesQuotationLineIn(item_id=item.id, product_name="ignored", qty=2, unit_price=1),
        from_master=True,
    )
    assert resolved["unit_price"] == 1000.0
    assert resolved["tax_pct"] == 18.0
    assert resolved["unit_name"] == "Nos"

    sq = SalesQuotation(
        quote_no="QT-SNAP-1",
        status=SalesQuoteStatus.DRAFT,
        customer_name="Snap Customer",
        quote_date=date(2026, 12, 29),
        expiry_date=date(2027, 1, 29),
        subtotal=2000.0,
        tax_total=360.0,
        grand_total=2360.0,
    )
    db_session.add(sq)
    db_session.flush()
    db_session.add(
        SalesQuotationLine(
            quotation_id=sq.id,
            item_id=item.id,
            product_name=resolved["product_name"],
            qty=2,
            unit_id=resolved["unit_id"],
            unit_name=resolved["unit_name"],
            unit_price=resolved["unit_price"],
            tax_rate_id=resolved["tax_rate_id"],
            tax_pct=resolved["tax_pct"],
            tax_amount=resolved["tax_amount"],
            line_total=resolved["line_total"],
        )
    )
    db_session.commit()

    # Now change Item Master price and GST
    item.sales_price = 9999.0
    item.sales_tax_pct = 5.0
    db_session.commit()

    # Updating qty on the existing draft line must keep the original 1000.0 & 18% snapshot
    out = update_quotation(
        sq.id,
        SalesQuotationUpdate(
            lines=[SalesQuotationLineIn(item_id=item.id, product_name="Kit A", qty=3)]
        ),
        db=db_session,
        user=type("U", (), {"id": 1})(),
    )
    assert out.lines[0].unit_price == 1000.0
    assert out.lines[0].tax_pct == 18.0
    assert out.subtotal == 3000.0
    assert out.tax_total == 540.0


def test_item_import_upsert_and_stock_update(db_session):
    from app.api.v1.inventory import import_items
    from app.models.inventory import InvStockBalance
    from app.schemas.inventory import InvItemImportRequest, InvItemImportRow

    _seed_base(db_session)
    db_session.commit()

    # 1. Create new item with opening stock = 2 (including all mandatory fields)
    res1 = import_items(
        InvItemImportRequest(
            rows=[
                InvItemImportRow(
                    name="Fare Meter",
                    category="Meters",
                    unit="Nos",
                    item_type="GOODS",
                    tracking_mode="BY_QUANTITY",
                    current_stock_qty="2",
                    purchase_price="500",
                    sales_price="800",
                    hsn_sac_code="9029",
                )
            ]
        ),
        db=db_session,
        user=type("U", (), {"id": 1})(),
    )
    assert res1.created == 1
    assert res1.stock_adjusted == 1

    item = db_session.query(InvItem).filter(InvItem.name == "Fare Meter").one()
    bal = db_session.query(InvStockBalance).filter(InvStockBalance.item_id == item.id).one()
    assert bal.qty == 2.0

    # 2. Re-import with item_id to rename to "Fare Meter DLX" and update stock to 4
    res2 = import_items(
        InvItemImportRequest(
            rows=[
                InvItemImportRow(
                    item_id=str(item.id),
                    name="Fare Meter DLX",
                    category="Meters",
                    unit="Nos",
                    item_type="GOODS",
                    tracking_mode="BY_QUANTITY",
                    current_stock_qty="4",
                    purchase_price="500",
                    sales_price="900",
                    hsn_sac_code="9029",
                )
            ]
        ),
        db=db_session,
        user=type("U", (), {"id": 1})(),
    )
    assert res2.updated == 1
    assert res2.stock_adjusted == 1

    db_session.refresh(item)
    db_session.refresh(bal)
    assert item.name == "Fare Meter DLX"
    assert float(item.sales_price) == 900.0
    assert bal.qty == 4.0


def test_bulk_import_goods_receipts_and_adjustments_with_serials(db_session):
    from app.api.v1.inventory import import_adjustments, import_goods_receipts
    from app.models.inventory import InvAdjustment, InvGoodsReceipt, InvSupplier
    from app.schemas.inventory import (
        InvAdjImportRequest,
        InvAdjImportRow,
        InvGrImportRequest,
        InvGrImportRow,
    )

    store, loc1, _, ser_item = _seed_base(db_session)
    loc1.is_default = True
    qty_item = InvItem(sku="ITEM-QTY-IMP", name="First Aid Kit", tracking_mode="BY_QUANTITY")
    sup1 = InvSupplier(name="ABC Suppliers", code="SUP-ABC")
    sup2 = InvSupplier(name="XYZ Traders", code="SUP-XYZ")
    db_session.add_all([qty_item, sup1, sup2])
    db_session.flush()

    user_stub = type("U", (), {"id": 1})()

    # 1. Bulk import Goods Receipts with doc_ref grouping + multi-serial splitting + auto_approve=True
    gr_res = import_goods_receipts(
        InvGrImportRequest(
            auto_approve=True,
            rows=[
                InvGrImportRow(
                    doc_ref="GR-01",
                    supplier="ABC Suppliers",
                    receipt_date="2026-12-31",
                    item=ser_item.name,
                    qty="2",
                    serial_numbers="SN-B1, SN-B2",
                    unit_cost="12000",
                    notes="Batch 1",
                ),
                InvGrImportRow(
                    doc_ref="GR-01",
                    supplier="ABC Suppliers",
                    receipt_date="2026-12-31",
                    item="First Aid Kit",
                    qty="5",
                    serial_numbers="",
                    unit_cost="150",
                    notes="Batch 1",
                ),
                InvGrImportRow(
                    doc_ref="GR-02",
                    supplier="SUP-XYZ",
                    receipt_date="2026-12-31",
                    item=ser_item.sku,
                    qty="1",
                    serial_numbers="SN-B3",
                    unit_cost="12000",
                ),
            ],
        ),
        db=db_session,
        user=user_stub,
    )
    assert gr_res.errors == []
    assert gr_res.documents_created == 2
    assert gr_res.lines_created == 4  # 2 split serial lines + 1 qty line + 1 serial line

    grs = db_session.query(InvGoodsReceipt).order_by(InvGoodsReceipt.id.asc()).all()
    assert len(grs) == 2
    assert len(grs[0].lines) == 3
    assert len(grs[1].lines) == 1
    assert grs[0].status == InvDocStatus.APPROVED

    for sn in ("SN-B1", "SN-B2", "SN-B3"):
        rec = db_session.query(InvSerial).filter(InvSerial.serial_no == sn).one()
        assert rec.status == InvSerialStatus.IN_STOCK

    # 2. Bulk import Adjustments (COUNT + DAMAGE) with auto_approve=True
    adj_res = import_adjustments(
        InvAdjImportRequest(
            auto_approve=True,
            rows=[
                InvAdjImportRow(
                    doc_ref="ADJ-01",
                    adjustment_type="COUNT",
                    adj_date="2026-12-31",
                    store=store.name,
                    location=loc1.name,
                    item=ser_item.name,
                    qty="2",
                    serial_numbers="SN-A1, SN-A2",
                    unit_cost="12000",
                    reason="Opening count",
                ),
                InvAdjImportRow(
                    doc_ref="ADJ-02",
                    adjustment_type="DAMAGE",
                    adj_date="2026-12-31",
                    store=store.name,
                    location=loc1.name,
                    item=ser_item.name,
                    qty="1",
                    serial_numbers="SN-A1",
                    unit_cost="12000",
                    reason="Damaged in transit",
                ),
            ],
        ),
        db=db_session,
        user=user_stub,
    )
    assert adj_res.errors == []
    assert adj_res.documents_created == 2
    assert adj_res.lines_created == 3

    adjs = db_session.query(InvAdjustment).order_by(InvAdjustment.id.asc()).all()
    assert len(adjs) == 2
    assert adjs[0].status == InvDocStatus.APPROVED
    assert adjs[1].status == InvDocStatus.APPROVED
    sn_a2 = db_session.query(InvSerial).filter(InvSerial.serial_no == "SN-A2").one()
    assert sn_a2.status == InvSerialStatus.IN_STOCK
    sn_a1 = db_session.query(InvSerial).filter(InvSerial.serial_no == "SN-A1").one()
    assert sn_a1.status != InvSerialStatus.IN_STOCK


def test_gr_pdf_import_preview_and_confirm(db_session):
    import asyncio
    from io import BytesIO
    from fastapi import UploadFile
    from app.api.v1.inventory import confirm_goods_receipt_pdf, preview_goods_receipt_pdf
    from app.models.inventory import InvGoodsReceipt, InvSupplier
    from app.schemas.inventory import InvGrPdfConfirmRequest, InvGrPdfConfirmRow

    store, loc1, _, ser_item = _seed_base(db_session)
    loc1.is_default = True
    ser_item.internal_reference = "CLA0201A"
    qty_item = InvItem(
        sku="MCA0202D",
        internal_reference="MCA0202D",
        name="Controller Mnt Bkt",
        tracking_mode="BY_QUANTITY",
    )
    sup = InvSupplier(name="Konwert Main WH", code="SUP-KWH")
    db_session.add_all([qty_item, sup])
    db_session.flush()

    # Build a minimal valid PDF containing multi-line wrapped Traceability Report lines (1 serial, 1 non-serial qty=5, 1 unknown part)
    stream_lines = [
        "BT",
        "/F1 10 Tf",
        "40 760 Td",
        "(Traceability Report Reference: KIM/DC/0109/26-27) Tj",
        "0 -20 Td",
        "(KIM/DC/0109/26-27) Tj",
        "0 -12 Td",
        "([CLA0201A] Instrument Cluster Assy 8D CN) Tj",
        "0 -12 Td",
        "(Series) Tj",
        "0 -12 Td",
        "(30/11/2026 05:47:40) Tj",
        "0 -12 Td",
        "(pm) Tj",
        "0 -12 Td",
        "(CLA0201A0726A100014  WH/Stock  RFC-BLR MAIN  1.00 Nos) Tj",
        "0 -20 Td",
        "(KIM/DC/0109/26-27  [MCA0202D] Controller Mnt Bkt  30/11/2026 05:47:40 pm  WH/Stock  RFC-BLR MAIN  5.00 Nos) Tj",
        "0 -20 Td",
        "(KIM/DC/0109/26-27  [NEW999] Unknown Harness  30/11/2026 05:47:40 pm  NEW999SN01  WH/Stock  RFC-BLR MAIN  1.00 Nos) Tj",
        "ET",
    ]
    stream_bytes = "\n".join(stream_lines).encode("latin-1")
    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream_bytes)} >> stream\n".encode("latin-1") + stream_bytes + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]
    pdf_buf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for obj in objects:
        offsets.append(len(pdf_buf))
        pdf_buf.extend(obj)
    xref_pos = len(pdf_buf)
    pdf_buf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets:
        pdf_buf.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    pdf_buf.extend(f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1"))

    user_stub = type("U", (), {"id": 1})()
    upload = UploadFile(filename="traceability.pdf", file=BytesIO(bytes(pdf_buf)))
    preview = asyncio.run(preview_goods_receipt_pdf(file=upload, db=db_session, user=user_stub))

    assert preview.reference == "KIM/DC/0109/26-27"
    assert preview.total_rows == 3
    assert preview.ready_count == 2
    assert preview.new_items_count == 1
    assert preview.error_count == 0
    assert preview.rows[0].serial_no == "CLA0201A0726A100014"
    assert preview.rows[1].serial_no == ""
    assert preview.rows[1].qty == 5.0
    assert preview.rows[2].status == "NEW_PRODUCT"
    assert preview.rows[2].part_number == "NEW999"

    # Confirm the READY rows
    confirm_res = confirm_goods_receipt_pdf(
        InvGrPdfConfirmRequest(
            supplier_id=sup.id,
            auto_approve=True,
            rows=[
                InvGrPdfConfirmRow(
                    reference=r.reference,
                    item_id=r.item_id,
                    receipt_date=r.receipt_date,
                    serial_no=r.serial_no,
                    qty=r.qty,
                )
                for r in preview.rows
                if r.status == "READY"
            ],
        ),
        db=db_session,
        user=user_stub,
    )
    assert confirm_res.errors == []
    assert confirm_res.documents_created == 1
    assert confirm_res.lines_created == 2

    gr = db_session.query(InvGoodsReceipt).order_by(InvGoodsReceipt.id.desc()).first()
    assert gr.notes == "Ref: KIM/DC/0109/26-27"
    assert gr.status == InvDocStatus.APPROVED
    sn_rec = db_session.query(InvSerial).filter(InvSerial.serial_no == "CLA0201A0726A100014").one()
    assert sn_rec.status == InvSerialStatus.IN_STOCK

    # Goods Receipts cannot be edited once created (even admin)
    from fastapi import HTTPException
    from app.api.v1.inventory import update_gr
    from app.schemas.inventory import InvGoodsReceiptUpdate

    with pytest.raises(HTTPException) as exc:
        update_gr(
            gr.id,
            InvGoodsReceiptUpdate(notes="Tampered"),
            db=db_session,
            user=user_stub,
        )
    assert exc.value.status_code == 400
    assert "cannot be edited" in exc.value.detail


def test_inactive_sku_remapped_to_active_on_sales_and_service_indent(db_session):
    from app.api.v1.inventory import _issue_line_data
    from app.api.v1.sales import _create_sales_indent_for_quotation
    from app.models.sales import SalesQuotation, SalesQuotationLine, SalesQuoteStatus
    from app.schemas.inventory import InvIssueLineCreate

    store, loc1, _, active_item = _seed_base(db_session)
    archived_item = InvItem(
        sku="ITEM-OLD-108",
        name=active_item.name,
        tracking_mode="BY_SERIAL_NUMBER",
        is_active=False,
    )
    db_session.add(archived_item)
    db_session.flush()

    # 1. Sales Indent auto-remaps archived_item -> active_item
    sq = SalesQuotation(
        quote_no="QUO-REMAP-1",
        status=SalesQuoteStatus.CONFIRMED,
        customer_name="Remap Customer",
        quote_date=date(2026, 12, 31),
        expiry_date=date(2027, 1, 30),
    )
    db_session.add(sq)
    db_session.flush()
    sq_line = SalesQuotationLine(
        quotation_id=sq.id,
        item_id=archived_item.id,
        product_name=archived_item.name,
        qty=1,
        unit_price=1000,
    )
    db_session.add(sq_line)
    db_session.flush()

    _create_sales_indent_for_quotation(db_session, sq, user_id=1)
    db_session.refresh(sq_line)
    assert sq_line.item_id == active_item.id
    indent = db_session.query(InvIssue).filter(InvIssue.sales_quotation_id == sq.id).one()
    assert indent.lines[0].item_id == active_item.id

    # 2. Service Indent (_issue_line_data) auto-remaps archived_item -> active_item
    line_dict = _issue_line_data(
        db_session,
        InvIssueLineCreate(item_id=archived_item.id, qty=1),
        default_store_id=store.id,
        default_location_id=loc1.id,
    )
    assert line_dict["item_id"] == active_item.id


def test_update_serial_bom_components(db_session):
    from fastapi import HTTPException
    from app.api.v1.inventory import update_serial_bom_components
    from app.schemas.inventory import InvBomSerialIn, InvSerialBomComponentsUpdate

    store, loc1, _, ser_item = _seed_base(db_session)
    for sn in ("KIT-SN-1", "KIT-SN-2"):
        inventory_service.apply_delta(
            db_session,
            item_id=ser_item.id,
            store_id=store.id,
            location_id=loc1.id,
            batch_no="",
            serial_no=sn,
            expiry_date=None,
            delta_qty=1,
            in_cost=1000,
            move_type=InvMoveType.RECEIPT,
            document_no="GR-KIT-1",
            source_doc_type="gr",
            source_doc_id=99,
            created_by_id=None,
        )

    s1 = db_session.query(InvSerial).filter(InvSerial.serial_no == "KIT-SN-1").one()
    s2 = db_session.query(InvSerial).filter(InvSerial.serial_no == "KIT-SN-2").one()
    user_stub = type("U", (), {"id": 1})()

    # Save component serial on KIT-SN-1
    updated = update_serial_bom_components(
        s1.id,
        InvSerialBomComponentsUpdate(
            bom_components=[
                InvBomSerialIn(
                    part_number="MOT-01",
                    product_name="Motor",
                    uom="Nos",
                    unit_index=1,
                    serial_no="MOT-SN-100",
                    is_serial_mandatory=True,
                )
            ]
        ),
        db=db_session,
        user=user_stub,
    )
    assert len(updated.bom_components) == 1
    assert updated.bom_components[0].serial_no == "MOT-SN-100"

    # Duplicate component serial on KIT-SN-2 must be rejected
    with pytest.raises(HTTPException) as exc:
        update_serial_bom_components(
            s2.id,
            InvSerialBomComponentsUpdate(
                bom_components=[
                    InvBomSerialIn(
                        part_number="MOT-01",
                        product_name="Motor",
                        uom="Nos",
                        unit_index=1,
                        serial_no="MOT-SN-100",
                        is_serial_mandatory=True,
                    )
                ]
            ),
            db=db_session,
            user=user_stub,
        )
    assert exc.value.status_code == 400
    assert "already registered" in exc.value.detail


def test_parse_bom_pdf_extracts_part_numbers_and_serials():
    import asyncio
    from io import BytesIO
    from fastapi import UploadFile
    from app.api.v1.inventory import parse_bom_pdf

    stream_lines = [
        "BT",
        "/F1 10 Tf",
        "40 760 Td",
        "(Traceability Report Reference: KIM101021226A100006) Tj",
        "0 -20 Td",
        "(WH/MO/00108  [MCA0201A] Controller  29/12/2026 04:51:00 pm  MCA0201A0426A100020  WH/Pre-Production  Production  1.00 Nos) Tj",
        "0 -20 Td",
        "(WH/MO/00108  [THR0203B] Throttle Pipe  29/12/2026 04:51:00 pm  THR0203BA1026A100045  WH/Pre-Production  Production  1.00 Nos) Tj",
        "0 -20 Td",
        "(WH/MO/00108  [THR0203B] Throttle Pipe  29/12/2026 04:51:00 pm  THR0203BA1026A100007  WH/Pre-Production  Production  1.00 Nos) Tj",
        "0 -20 Td",
        "(WH/MO/00108  [MIS0205A] Fasteners  29/12/2026 04:51:00 pm  WH/Pre-Production  Production  1.00 Set's) Tj",
        "ET",
    ]
    stream_bytes = "\n".join(stream_lines).encode("latin-1")
    objects = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
        f"4 0 obj << /Length {len(stream_bytes)} >> stream\n".encode("latin-1") + stream_bytes + b"\nendstream endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    ]
    pdf_buf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for obj in objects:
        offsets.append(len(pdf_buf))
        pdf_buf.extend(obj)
    xref_pos = len(pdf_buf)
    pdf_buf.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets:
        pdf_buf.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    pdf_buf.extend(f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1"))

    user_stub = type("U", (), {"id": 1})()
    upload = UploadFile(filename="mo_trace.pdf", file=BytesIO(bytes(pdf_buf)))
    out = asyncio.run(parse_bom_pdf(file=upload, user=user_stub))

    assert out.reference == "KIM101021226A100006"
    assert len(out.items) == 4
    assert out.items[0].part_number == "MCA0201A"
    assert out.items[0].serial_no == "MCA0201A0426A100020"
    assert out.items[1].part_number == "THR0203B"
    assert out.items[1].serial_no == "THR0203BA1026A100045"
    assert out.items[2].part_number == "THR0203B"
    assert out.items[2].serial_no == "THR0203BA1026A100007"
    assert out.items[3].part_number == "MIS0205A"
    assert out.items[3].serial_no == ""
