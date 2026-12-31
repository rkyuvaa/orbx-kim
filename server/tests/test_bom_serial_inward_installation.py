"""End-to-end tests for BOM component serial tracking from GRN Inward to KIT Installation & Installed Vehicles."""

from datetime import date

from app.core.security import create_access_token
from app.models.enums import UserRole
from app.models.inventory import (
    InvItem,
    InvLocation,
    InvSerial,
    InvSerialStatus,
    InvStore,
    InvSupplier,
    InvUnit,
)
from app.models.sales import SalesQuotation, SalesQuotationLine, SalesQuoteStatus
from tests.conftest import make_user


def _auth_headers(db) -> dict:
    user = make_user("bomadmin@example.com", UserRole.ADMIN, "BOM Admin")
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(str(user.id), user.role.value)
    return {"Authorization": f"Bearer {token}"}


def _seed_inventory_and_bom(client, db, headers):
    db.add_all(
        [
            InvUnit(name="Numbers", code="NOS", is_active=True),
            InvUnit(name="Kit", code="KIT", is_active=True),
        ]
    )
    store = InvStore(name="Main Store", code="MAIN")
    db.add(store)
    db.flush()
    loc = InvLocation(store_id=store.id, name="Receiving", code="RCV", is_default=True)
    supplier = InvSupplier(name="Jet Parts Vendor", code="SUP-JET", is_active=True)
    item = InvItem(
        sku="XJET-180",
        name="X Jet 180",
        item_type="GOODS",
        tracking_mode="BY_SERIAL_NUMBER",
        is_active=True,
    )
    db.add_all([loc, supplier, item])
    db.commit()
    db.refresh(loc)
    db.refresh(supplier)
    db.refresh(item)

    bom_res = client.post(
        "/api/v1/kit-installation/boms",
        json={
            "bom_code": "BOM-XJET-180",
            "name": "X Jet 180",
            "uom": "Kit",
            "version": "1.0",
            "is_active": True,
            "inv_item_id": item.id,
            "lines": [
                {
                    "part_number": "COMP-A",
                    "product_name": "Component A",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                },
                {
                    "part_number": "COMP-B",
                    "product_name": "Component B",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                },
                {
                    "part_number": "COMP-C",
                    "product_name": "Component C",
                    "quantity": 2,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                },
            ],
        },
        headers=headers,
    )
    assert bom_res.status_code == 201, bom_res.text
    return store, loc, supplier, item, bom_res.json()


def test_grn_bom_serials_inward_immutability_and_scan_verify_installation(client, db):
    headers = _auth_headers(db)
    store, loc, supplier, item, bom = _seed_inventory_and_bom(client, db, headers)

    # 1. Fetching item BOM expands Component C (qty 2) into 2 serial slots
    bom_lookup = client.get(f"/api/v1/inventory/items/{item.id}/bom", headers=headers)
    assert bom_lookup.status_code == 200, bom_lookup.text
    bom_summary = bom_lookup.json()
    assert bom_summary["has_bom"] is True
    assert bom_summary["bom_code"] == "BOM-XJET-180"
    assert len(bom_summary["slots"]) == 4
    assert [s["part_number"] for s in bom_summary["slots"]] == [
        "COMP-A",
        "COMP-B",
        "COMP-C",
        "COMP-C",
    ]
    assert [s["unit_index"] for s in bom_summary["slots"]] == [1, 1, 1, 2]

    # 2. Creating GRN without mandatory BOM component serials is rejected
    bad_gr = client.post(
        "/api/v1/inventory/goods-receipts",
        json={
            "supplier_id": supplier.id,
            "receipt_date": date.today().isoformat(),
            "lines": [
                {
                    "item_id": item.id,
                    "qty": 1,
                    "serial_no": "AB0001",
                    "unit_cost": 1000,
                    "store_id": store.id,
                    "location_id": loc.id,
                    "bom_serials": [],
                }
            ],
        },
        headers=headers,
    )
    assert bad_gr.status_code == 400
    assert "BOM component serial number is required" in bad_gr.json()["detail"]

    # 3. Duplicate component serial in the same GRN is rejected
    slots = bom_summary["slots"]
    dup_bom_serials = [
        {**slots[0], "serial_no": "001"},
        {**slots[1], "serial_no": "022"},
        {**slots[2], "serial_no": "033"},
        {**slots[3], "serial_no": "033"},
    ]
    dup_gr = client.post(
        "/api/v1/inventory/goods-receipts",
        json={
            "supplier_id": supplier.id,
            "receipt_date": date.today().isoformat(),
            "lines": [
                {
                    "item_id": item.id,
                    "qty": 1,
                    "serial_no": "AB0001",
                    "unit_cost": 1000,
                    "store_id": store.id,
                    "location_id": loc.id,
                    "bom_serials": dup_bom_serials,
                }
            ],
        },
        headers=headers,
    )
    assert dup_gr.status_code == 400
    assert "Duplicate component serial" in dup_gr.json()["detail"]

    # 4. Create GRN with valid component serials for AB0001 and approve
    good_bom_serials = [
        {**slots[0], "serial_no": "001"},
        {**slots[1], "serial_no": "022"},
        {**slots[2], "serial_no": "033"},
        {**slots[3], "serial_no": "044"},
    ]
    create_gr = client.post(
        "/api/v1/inventory/goods-receipts",
        json={
            "supplier_id": supplier.id,
            "receipt_date": date.today().isoformat(),
            "lines": [
                {
                    "item_id": item.id,
                    "qty": 1,
                    "serial_no": "AB0001",
                    "unit_cost": 1000,
                    "store_id": store.id,
                    "location_id": loc.id,
                    "bom_serials": good_bom_serials,
                }
            ],
        },
        headers=headers,
    )
    assert create_gr.status_code == 201, create_gr.text
    gr_id = create_gr.json()["id"]

    approve_gr = client.post(
        f"/api/v1/inventory/goods-receipts/{gr_id}/approve",
        headers=headers,
    )
    assert approve_gr.status_code == 200, approve_gr.text

    # Verify InvSerial stored immutable BOM components snapshot
    serials_res = client.get(
        "/api/v1/inventory/serials",
        params={"search": "AB0001"},
        headers=headers,
    )
    assert serials_res.status_code == 200
    serials_list = serials_res.json()
    assert len(serials_list) == 1
    assert serials_list[0]["serial_no"] == "AB0001"
    assert [c["serial_no"] for c in serials_list[0]["bom_components"]] == [
        "001",
        "022",
        "033",
        "044",
    ]

    # 5. Modify the BOM template in Installation Configuration (future edit)
    upd_bom = client.put(
        f"/api/v1/kit-installation/boms/{bom['id']}",
        json={
            "version": "2.0",
            "lines": [
                {
                    "part_number": "COMP-NEW",
                    "product_name": "New Redesigned Part",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                }
            ],
        },
        headers=headers,
    )
    assert upd_bom.status_code == 200, upd_bom.text

    # New GRNs see BOM v2.0, while existing GRN & InvSerial AB0001 remain untouched!
    new_lookup = client.get(f"/api/v1/inventory/items/{item.id}/bom", headers=headers).json()
    assert new_lookup["bom_version"] == "2.0"
    assert [s["part_number"] for s in new_lookup["slots"]] == ["COMP-NEW"]

    kit_comps_res = client.get(
        "/api/v1/kit-installation/kit-serial/AB0001/components",
        headers=headers,
    )
    assert kit_comps_res.status_code == 200, kit_comps_res.text
    kit_comps = kit_comps_res.json()
    assert kit_comps["has_linked_components"] is True
    assert kit_comps["bom_version"] == "1.0"
    assert [s["part_number"] for s in kit_comps["slots"]] == [
        "COMP-A",
        "COMP-B",
        "COMP-C",
        "COMP-C",
    ]
    # Zero-copy guarantee: plaintext expected serials are NEVER present in response
    raw_text = kit_comps_res.text
    for secret_sn in ("001", "022", "033", "044"):
        assert f'"{secret_sn}"' not in raw_text

    # 6. Allocate AB0001 to a Confirmed Sales Order & check SO auto-load endpoint
    so = SalesQuotation(
        quote_no="QT-1001",
        order_no="SO-1001",
        status=SalesQuoteStatus.CONFIRMED,
        customer_name="Arun Kumar",
        customer_phone="9876543210",
        quote_date=date.today(),
        expiry_date=date.today(),
        vehicle_number="KA01AB1234",
        vehicle_year="2026",
        chassis_number="CHASSIS-99",
    )
    db.add(so)
    db.flush()
    db.add(
        SalesQuotationLine(
            quotation_id=so.id,
            item_id=item.id,
            product_name="X Jet 180",
            qty=1,
            unit_price=15000,
        )
    )
    ser_obj = db.query(InvSerial).filter(InvSerial.serial_no == "AB0001").first()
    ser_obj.status = InvSerialStatus.SOLD
    ser_obj.sales_order_id = so.id
    db.commit()

    so_vehicles = client.get("/api/v1/kit-installation/sales-orders/vehicles", headers=headers).json()
    assert len(so_vehicles) == 1
    assert so_vehicles[0]["vehicle_number"] == "KA01AB1234"
    assert so_vehicles[0]["kit_number"] == "AB0001"

    # 7. Scan-to-Verify component endpoint checks
    mismatch = client.post(
        "/api/v1/kit-installation/kit-serial/AB0001/verify-component",
        json={"part_number": "COMP-A", "serial_number": "WRONG-999", "already_scanned": []},
        headers=headers,
    ).json()
    assert mismatch["matched"] is False
    assert "Not matched" in mismatch["message"]

    match_c1 = client.post(
        "/api/v1/kit-installation/kit-serial/AB0001/verify-component",
        json={"part_number": "COMP-C", "serial_number": "033", "already_scanned": []},
        headers=headers,
    ).json()
    assert match_c1["matched"] is True

    dup_c2 = client.post(
        "/api/v1/kit-installation/kit-serial/AB0001/verify-component",
        json={"part_number": "COMP-C", "serial_number": "033", "already_scanned": ["033"]},
        headers=headers,
    ).json()
    assert dup_c2["matched"] is False

    match_c2 = client.post(
        "/api/v1/kit-installation/kit-serial/AB0001/verify-component",
        json={"part_number": "COMP-C", "serial_number": "044", "already_scanned": ["033"]},
        headers=headers,
    ).json()
    assert match_c2["matched"] is True

    # 8. Installation creation rejects mismatched serial and succeeds with matched serials
    slots_for_inst = kit_comps["slots"]
    bad_inst = client.post(
        "/api/v1/kit-installation/installations",
        json={
            "status": "COMPLETED",
            "bom_id": bom["id"],
            "sales_order_id": so.id,
            "vehicle_number": "KA01AB1234",
            "customer_name": "Arun Kumar",
            "kit_number": "AB0001",
            "components": [
                {
                    "part_number": slots_for_inst[0]["part_number"],
                    "product_name": slots_for_inst[0]["product_name"],
                    "serial_number": "WRONG",
                    "quantity": 1,
                    "uom": slots_for_inst[0]["uom"],
                    "is_serial_mandatory": True,
                },
                {
                    "part_number": slots_for_inst[1]["part_number"],
                    "product_name": slots_for_inst[1]["product_name"],
                    "serial_number": "022",
                    "quantity": 1,
                    "uom": slots_for_inst[1]["uom"],
                    "is_serial_mandatory": True,
                },
                {
                    "part_number": slots_for_inst[2]["part_number"],
                    "product_name": slots_for_inst[2]["product_name"],
                    "serial_number": "033",
                    "quantity": 1,
                    "uom": slots_for_inst[2]["uom"],
                    "is_serial_mandatory": True,
                },
                {
                    "part_number": slots_for_inst[3]["part_number"],
                    "product_name": slots_for_inst[3]["product_name"],
                    "serial_number": "044",
                    "quantity": 1,
                    "uom": slots_for_inst[3]["uom"],
                    "is_serial_mandatory": True,
                },
            ],
        },
        headers=headers,
    )
    assert bad_inst.status_code == 422
    assert "Not matched" in bad_inst.json()["detail"]

    good_inst = client.post(
        "/api/v1/kit-installation/installations",
        json={
            "status": "COMPLETED",
            "bom_id": bom["id"],
            "sales_order_id": so.id,
            "vehicle_number": "KA01AB1234",
            "customer_name": "Arun Kumar",
            "kit_number": "AB0001",
            "installation_completed_on": date.today().isoformat(),
            "components": [
                {
                    "part_number": s["part_number"],
                    "product_name": s["product_name"],
                    "serial_number": sn,
                    "quantity": 1,
                    "uom": s["uom"],
                    "is_serial_mandatory": True,
                }
                for s, sn in zip(slots_for_inst, ["001", "022", "033", "044"])
            ],
        },
        headers=headers,
    )
    assert good_inst.status_code == 201, good_inst.text

    # 9. Installed Vehicles Master filter & component serial search returns the record
    iv_res = client.get(
        "/api/v1/kit-installation/installations",
        params={"completed_only": True, "search": "044"},
        headers=headers,
    )
    assert iv_res.status_code == 200
    iv_list = iv_res.json()
    assert len(iv_list) == 1
    assert iv_list[0]["vehicle_number"] == "KA01AB1234"
    assert iv_list[0]["kit_number"] == "AB0001"


def test_draft_grn_snapshot_survives_bom_edit_and_legacy_installed_vehicle_master(client, db):
    headers = _auth_headers(db)
    store, loc, supplier, item, bom = _seed_inventory_and_bom(client, db, headers)

    bom_summary = client.get(f"/api/v1/inventory/items/{item.id}/bom", headers=headers).json()
    slots = bom_summary["slots"]

    # Create a DRAFT GRN with BOM v1.0 serials
    draft_gr = client.post(
        "/api/v1/inventory/goods-receipts",
        json={
            "supplier_id": supplier.id,
            "receipt_date": date.today().isoformat(),
            "lines": [
                {
                    "item_id": item.id,
                    "qty": 1,
                    "serial_no": "CD0002",
                    "unit_cost": 1000,
                    "store_id": store.id,
                    "location_id": loc.id,
                    "bom_serials": [
                        {**slots[0], "serial_no": "011"},
                        {**slots[1], "serial_no": "122"},
                        {**slots[2], "serial_no": "233"},
                        {**slots[3], "serial_no": "344"},
                    ],
                }
            ],
        },
        headers=headers,
    )
    assert draft_gr.status_code == 201, draft_gr.text
    gr_id = draft_gr.json()["id"]

    # Edit BOM in Configuration to completely different components (v2.0)
    upd_bom = client.put(
        f"/api/v1/kit-installation/boms/{bom['id']}",
        json={
            "version": "2.0",
            "lines": [
                {
                    "part_number": "COMP-Z",
                    "product_name": "Replaced Part Z",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                }
            ],
        },
        headers=headers,
    )
    assert upd_bom.status_code == 200

    # Existing Draft GRN still loads & can be updated/approved with its original BOM v1.0 snapshot
    existing_gr = client.get("/api/v1/inventory/goods-receipts", headers=headers).json()
    target_gr = next(g for g in existing_gr if g["id"] == gr_id)
    assert [b["serial_no"] for b in target_gr["lines"][0]["bom_serials"]] == ["011", "122", "233", "344"]

    patched = client.patch(
        f"/api/v1/inventory/goods-receipts/{gr_id}",
        json={
            "notes": "Updated note after BOM edit",
            "lines": [
                {
                    "item_id": item.id,
                    "qty": 1,
                    "serial_no": "CD0002",
                    "unit_cost": 1000,
                    "store_id": store.id,
                    "location_id": loc.id,
                    "bom_serials": [
                        {**bs, "serial_no": "911" if bs["serial_no"] == "011" else bs["serial_no"]}
                        for bs in target_gr["lines"][0]["bom_serials"]
                    ],
                }
            ],
        },
        headers=headers,
    )
    assert patched.status_code == 200, patched.text

    approved = client.post(
        f"/api/v1/inventory/goods-receipts/{gr_id}/approve",
        headers=headers,
    )
    assert approved.status_code == 200, approved.text
    assert [b["serial_no"] for b in approved.json()["lines"][0]["bom_serials"]] == ["911", "122", "233", "344"]

    # SalesQuotationLine.serial_numbers fallback loads kit_number in SO lookup
    so2 = SalesQuotation(
        quote_no="QT-1002",
        order_no="SO-1002",
        status=SalesQuoteStatus.CONFIRMED,
        customer_name="Legacy SO Customer",
        quote_date=date.today(),
        expiry_date=date.today(),
        vehicle_number="TN09XY9999",
    )
    db.add(so2)
    db.flush()
    db.add(
        SalesQuotationLine(
            quotation_id=so2.id,
            item_id=item.id,
            product_name="X Jet 180",
            qty=1,
            unit_price=15000,
            serial_numbers="CD0002",
        )
    )
    db.commit()

    so_list = client.get("/api/v1/kit-installation/sales-orders/vehicles", headers=headers).json()
    matched_so = next(v for v in so_list if v["vehicle_number"] == "TN09XY9999")
    assert matched_so["kit_number"] == "CD0002"

    # Legacy manual Installed Vehicle entry (not linked to inventory serial) works in Master
    manual_iv = client.post(
        "/api/v1/kit-installation/installations",
        json={
            "status": "COMPLETED",
            "vehicle_number": "MH12ZZ0001",
            "customer_name": "Legacy Owner",
            "kit_number": "LEGACY-KIT-77",
            "product_name": "X Jet 180",
            "installation_completed_on": date.today().isoformat(),
            "components": [
                {
                    "part_number": "COMP-OLD",
                    "product_name": "Legacy Controller",
                    "serial_number": "LEG-007",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                }
            ],
        },
        headers=headers,
    )
    assert manual_iv.status_code == 201, manual_iv.text
    search_iv = client.get(
        "/api/v1/kit-installation/installations",
        params={"completed_only": True, "search": "LEG-007"},
        headers=headers,
    ).json()
    assert len(search_iv) == 1
    assert search_iv[0]["vehicle_number"] == "MH12ZZ0001"
