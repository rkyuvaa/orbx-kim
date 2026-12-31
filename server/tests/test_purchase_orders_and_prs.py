from datetime import date

from app.models.inventory import (
    InvItem,
    InvLocation,
    InvStore,
    InvSupplier,
    InvTaxRate,
    InvUnit,
)
from app.models.rbac import Role
from tests.conftest import auth_headers, login


def _seed_inventory_masters(db):
    store = InvStore(name="Main Store", code="MAIN")
    db.add(store)
    db.flush()

    loc = InvLocation(store_id=store.id, name="Bay A", code="BAY-A", is_default=True)
    unit = InvUnit(name="Nos", code="NOS")
    tax = InvTaxRate(name="GST 18%", rate=18.0)
    sup = InvSupplier(name="Bosch India", code="BOSCH")
    db.add_all([loc, unit, tax, sup])
    db.flush()

    item = InvItem(
        sku="OIL-001",
        name="Engine Oil 5W30",
        unit_id=unit.id,
        tax_rate_id=tax.id,
        purchase_price=500.0,
    )
    db.add(item)
    db.commit()
    return {"store": store, "loc": loc, "unit": unit, "tax": tax, "sup": sup, "item": item}


def test_pr_and_po_detailed_fields_and_roundtrip(seeded_client, db):
    m = _seed_inventory_masters(db)
    token = login(seeded_client, "admin@kim.com")
    headers = auth_headers(token)

    # 1. Create Purchase Request with all new fields
    pr_payload = {
        "supplier_id": m["sup"].id,
        "ship_to_location_id": m["loc"].id,
        "vendor_reference": "QT-2026-01",
        "request_date": "2026-12-12",
        "expected_date": "2026-12-20",
        "notes": "Urgent stock",
        "lines": [
            {
                "item_id": m["item"].id,
                "qty": 4,
                "unit_id": m["unit"].id,
                "est_unit_price": 500.0,
                "tax_rate_id": m["tax"].id,
            }
        ],
    }
    res = seeded_client.post("/api/v1/inventory/purchase-requests", json=pr_payload, headers=headers)
    assert res.status_code == 201, res.text
    pr = res.json()
    assert pr["supplier_id"] == m["sup"].id
    assert pr["ship_to_location_id"] == m["loc"].id
    assert pr["vendor_reference"] == "QT-2026-01"
    assert pr["request_date"] == "2026-12-12"
    assert pr["expected_date"] == "2026-12-20"
    assert pr["untaxed_amount"] == 2000.0
    assert pr["tax_amount"] == 360.0
    assert pr["total_amount"] == 2360.0
    assert pr["lines"][0]["unit_id"] == m["unit"].id
    assert pr["lines"][0]["subtotal"] == 2000.0

    # 2. Update Draft PR and verify DB round-trip via GET list
    upd = seeded_client.patch(
        f"/api/v1/inventory/purchase-requests/{pr['id']}",
        json={"vendor_reference": "QT-2026-02"},
        headers=headers,
    )
    assert upd.status_code == 200, upd.text
    prs = seeded_client.get("/api/v1/inventory/purchase-requests", headers=headers).json()
    assert any(row["id"] == pr["id"] and row["vendor_reference"] == "QT-2026-02" for row in prs)

    # 3. Approve PR and convert to PO
    app_res = seeded_client.post(f"/api/v1/inventory/purchase-requests/{pr['id']}/approve", headers=headers)
    assert app_res.status_code == 200, app_res.text
    assert app_res.json()["status"] == "APPROVED"

    po_from_pr = seeded_client.post(f"/api/v1/inventory/purchase-requests/{pr['id']}/create-po", headers=headers)
    assert po_from_pr.status_code == 201, po_from_pr.text
    po = po_from_pr.json()
    assert po["supplier_id"] == m["sup"].id
    assert po["ship_to_location_id"] == m["loc"].id
    assert po["vendor_reference"] == "QT-2026-02"
    assert po["order_date"] == date.today().isoformat()
    assert po["total_amount"] == 2360.0
    assert po["lines"][0]["unit_id"] == m["unit"].id

    # 4. Direct PO create + edit + approve + lock check
    po2_res = seeded_client.post(
        "/api/v1/inventory/purchase-orders",
        json={
            "supplier_id": m["sup"].id,
            "ship_to_location_id": m["loc"].id,
            "vendor_reference": "PO-REF-99",
            "order_date": "2026-12-10",
            "expected_date": "2026-12-18",
            "lines": [
                {
                    "item_id": m["item"].id,
                    "qty": 2,
                    "unit_id": m["unit"].id,
                    "unit_price": 450.0,
                    "tax_rate_id": m["tax"].id,
                }
            ],
        },
        headers=headers,
    )
    assert po2_res.status_code == 201, po2_res.text
    po2 = po2_res.json()
    assert po2["untaxed_amount"] == 900.0
    assert po2["tax_amount"] == 162.0
    assert po2["total_amount"] == 1062.0

    # Approve and verify locked against edit
    assert seeded_client.post(f"/api/v1/inventory/purchase-orders/{po2['id']}/approve", headers=headers).status_code == 200
    locked_res = seeded_client.patch(
        f"/api/v1/inventory/purchase-orders/{po2['id']}",
        json={"vendor_reference": "SHOULD-FAIL"},
        headers=headers,
    )
    assert locked_res.status_code == 400


def test_value_based_approval_rules(seeded_client, db):
    m = _seed_inventory_masters(db)
    token = login(seeded_client, "admin@kim.com")
    headers = auth_headers(token)

    finance_role = db.query(Role).filter(Role.code == "finance_officer").first()
    assert finance_role is not None

    # Rule 1: PO <= 5000 -> auto-approve on submit
    r1 = seeded_client.post(
        "/api/v1/inventory/approval-rules",
        json={"doc_type": "PO", "min_amount": 0, "max_amount": 5000, "auto_approve": True},
        headers=headers,
    )
    assert r1.status_code == 201, r1.text

    # Rule 2: PO > 5000 -> requires finance_officer role
    r2 = seeded_client.post(
        "/api/v1/inventory/approval-rules",
        json={
            "doc_type": "PO",
            "min_amount": 5000.01,
            "max_amount": None,
            "auto_approve": False,
            "approver_role_id": finance_role.id,
        },
        headers=headers,
    )
    assert r2.status_code == 201, r2.text

    # Low-value PO (1000) -> submit auto-approves
    low_po = seeded_client.post(
        "/api/v1/inventory/purchase-orders",
        json={
            "supplier_id": m["sup"].id,
            "lines": [{"item_id": m["item"].id, "qty": 2, "unit_price": 500.0}],
        },
        headers=headers,
    ).json()
    sub_low = seeded_client.post(f"/api/v1/inventory/purchase-orders/{low_po['id']}/submit", headers=headers)
    assert sub_low.status_code == 200
    assert sub_low.json()["status"] == "APPROVED"

    # High-value PO (10000) -> submit stays PENDING_APPROVAL
    high_po = seeded_client.post(
        "/api/v1/inventory/purchase-orders",
        json={
            "supplier_id": m["sup"].id,
            "lines": [{"item_id": m["item"].id, "qty": 20, "unit_price": 500.0}],
        },
        headers=headers,
    ).json()
    sub_high = seeded_client.post(f"/api/v1/inventory/purchase-orders/{high_po['id']}/submit", headers=headers)
    assert sub_high.status_code == 200
    assert sub_high.json()["status"] == "PENDING_APPROVAL"

    # Negative validation: invalid ship_to_location_id
    bad_po = seeded_client.post(
        "/api/v1/inventory/purchase-orders",
        json={
            "supplier_id": m["sup"].id,
            "ship_to_location_id": 999999,
            "lines": [{"item_id": m["item"].id, "qty": 1, "unit_price": 100.0}],
        },
        headers=headers,
    )
    assert bad_po.status_code == 400


def test_grn_from_approved_po_updates_received_qty(seeded_client, db):
    m = _seed_inventory_masters(db)
    token = login(seeded_client, "admin@kim.com")
    headers = auth_headers(token)

    # Create and approve PO for qty 5
    po = seeded_client.post(
        "/api/v1/inventory/purchase-orders",
        json={
            "supplier_id": m["sup"].id,
            "ship_to_location_id": m["loc"].id,
            "lines": [{"item_id": m["item"].id, "qty": 5, "unit_price": 500.0}],
        },
        headers=headers,
    ).json()
    assert seeded_client.post(f"/api/v1/inventory/purchase-orders/{po['id']}/approve", headers=headers).status_code == 200
    po_line_id = po["lines"][0]["id"]

    # Create GRN linked to PO for partial qty 3 and approve
    gr = seeded_client.post(
        "/api/v1/inventory/goods-receipts",
        json={
            "po_id": po["id"],
            "supplier_id": m["sup"].id,
            "receipt_date": date.today().isoformat(),
            "lines": [
                {
                    "po_line_id": po_line_id,
                    "item_id": m["item"].id,
                    "qty": 3,
                    "unit_cost": 500.0,
                    "store_id": m["store"].id,
                    "location_id": m["loc"].id,
                }
            ],
        },
        headers=headers,
    )
    assert gr.status_code == 201, gr.text
    gr_id = gr.json()["id"]
    assert seeded_client.post(f"/api/v1/inventory/goods-receipts/{gr_id}/approve", headers=headers).status_code == 200

    # Verify PO line received_qty updated to 3
    pos = seeded_client.get("/api/v1/inventory/purchase-orders", headers=headers).json()
    updated_po = next(p for p in pos if p["id"] == po["id"])
    assert updated_po["lines"][0]["received_qty"] == 3.0
