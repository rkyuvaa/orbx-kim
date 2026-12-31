"""Tests for KIT Installation Configuration: Products, BOM Templates, and Import."""

from datetime import date

from app.core.security import create_access_token
from app.models.enums import UserRole
from app.models.inventory import InvItem, InvSerial, InvSerialStatus, InvUnit
from app.models.sales import SalesQuotation, SalesQuotationLine, SalesQuoteStatus
from tests.conftest import make_user


def _auth_headers(db) -> dict:
    user = make_user("kitadmin@example.com", UserRole.ADMIN, "Kit Admin")
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(str(user.id), user.role.value)
    return {"Authorization": f"Bearer {token}"}


def _seed_units(db) -> None:
    db.add_all(
        [
            InvUnit(name="Numbers", code="3", is_active=True),
            InvUnit(name="Kit", code="KIT", is_active=True),
            InvUnit(name="Meters", code="MTR", is_active=True),
        ]
    )
    db.commit()


def test_kit_product_crud_and_inventory_link(client, db):
    headers = _auth_headers(db)
    _seed_units(db)

    inv_item = InvItem(sku="INV-CTRL-01", name="Motor Controller 48V", item_type="GOODS")
    db.add(inv_item)
    db.commit()
    db.refresh(inv_item)

    # Create product linked to inventory item with mandatory serial number (using InvUnit.name)
    res = client.post(
        "/api/v1/kit-installation/products",
        json={
            "part_number": "PN-CTRL-01",
            "name": "Motor Controller 48V",
            "serial_number": "SN-CTRL-REF",
            "uom": "numbers",  # case-insensitive match to "Numbers"
            "is_serial_mandatory": True,
            "inv_item_id": inv_item.id,
        },
        headers=headers,
    )
    assert res.status_code == 201, res.text
    created = res.json()
    assert created["part_number"] == "PN-CTRL-01"
    assert created["uom"] == "Numbers"
    assert created["is_serial_mandatory"] is True
    assert created["inv_item_id"] == inv_item.id
    assert created["inv_item_sku"] == "INV-CTRL-01"

    # Duplicate part number rejected
    dup = client.post(
        "/api/v1/kit-installation/products",
        json={"part_number": "PN-CTRL-01", "name": "Dup", "uom": "Numbers"},
        headers=headers,
    )
    assert dup.status_code == 409

    # Reject UoM that does not match InvUnit.name
    bad_uom = client.post(
        "/api/v1/kit-installation/products",
        json={"part_number": "PN-BAD-UOM", "name": "Bad UOM", "uom": "3"},
        headers=headers,
    )
    assert bad_uom.status_code == 422

    # Toggle mandatory serial number off via PUT
    upd = client.put(
        f"/api/v1/kit-installation/products/{created['id']}",
        json={"is_serial_mandatory": False},
        headers=headers,
    )
    assert upd.status_code == 200
    assert upd.json()["is_serial_mandatory"] is False

    # List & Delete
    lst = client.get("/api/v1/kit-installation/products", headers=headers)
    assert lst.status_code == 200
    assert len(lst.json()) == 1

    dlt = client.delete(f"/api/v1/kit-installation/products/{created['id']}", headers=headers)
    assert dlt.status_code == 204


def test_bom_template_crud_with_mandatory_serial_lines(client, db):
    headers = _auth_headers(db)
    _seed_units(db)

    kit_inv_item = InvItem(sku="INV-KIT-3W", name="3W EV Retrofit Kit", item_type="GOODS")
    db.add(kit_inv_item)
    db.commit()
    db.refresh(kit_inv_item)

    p1 = client.post(
        "/api/v1/kit-installation/products",
        json={
            "part_number": "PN-BAT-01",
            "name": "Lithium Battery Pack",
            "uom": "Numbers",
            "is_serial_mandatory": True,
        },
        headers=headers,
    ).json()

    res = client.post(
        "/api/v1/kit-installation/boms",
        json={
            "bom_code": "BOM-3W-01",
            "name": "3W EV Retrofit Kit",
            "uom": "Kit",
            "version": "1.0",
            "is_active": True,
            "inv_item_id": kit_inv_item.id,
            "lines": [
                {
                    "product_id": p1["id"],
                    "part_number": "PN-BAT-01",
                    "product_name": "Lithium Battery Pack",
                    "serial_number": "BAT-2026-001",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                    "sort_order": 0,
                },
                {
                    "part_number": "PN-WIRE-02",
                    "product_name": "HV Wiring Harness",
                    "quantity": 2.5,
                    "uom": "Meters",
                    "is_serial_mandatory": False,
                    "sort_order": 1,
                },
            ],
        },
        headers=headers,
    )
    assert res.status_code == 201, res.text
    bom = res.json()
    assert bom["bom_code"] == "BOM-3W-01"
    assert bom["inv_item_id"] == kit_inv_item.id
    assert bom["inv_item_sku"] == "INV-KIT-3W"
    assert bom["inv_item_name"] == "3W EV Retrofit Kit"
    assert bom["line_count"] == 2
    assert bom["mandatory_serial_count"] == 1
    assert bom["lines"][0]["is_serial_mandatory"] is True
    assert bom["lines"][1]["is_serial_mandatory"] is False
    assert bom["lines"][1]["quantity"] == 2.5

    # Update BOM: toggle second line to mandatory serial
    upd = client.put(
        f"/api/v1/kit-installation/boms/{bom['id']}",
        json={
            "lines": [
                {
                    "product_id": p1["id"],
                    "part_number": "PN-BAT-01",
                    "product_name": "Lithium Battery Pack",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                    "sort_order": 0,
                },
                {
                    "part_number": "PN-WIRE-02",
                    "product_name": "HV Wiring Harness",
                    "quantity": 3,
                    "uom": "Meters",
                    "is_serial_mandatory": True,
                    "sort_order": 1,
                },
            ]
        },
        headers=headers,
    )
    assert upd.status_code == 200
    assert upd.json()["mandatory_serial_count"] == 2


def test_bom_import_matches_uom_name_and_blocks_unknown_uom(client, db):
    headers = _auth_headers(db)
    _seed_units(db)

    # Importing with invalid UoM (e.g. code "3" instead of Name "Numbers") must block the entire import
    blocked = client.post(
        "/api/v1/kit-installation/boms/import",
        json={
            "bom_code": "BOM-BLK-01",
            "bom_name": "Blocked Kit",
            "bom_uom": "Kit",
            "auto_create_products": True,
            "rows": [
                {
                    "part_number": "PN-MTR-100",
                    "product_name": "Hub Motor 2kW",
                    "quantity": "1",
                    "uom": "Numbers",
                    "is_serial_mandatory": "Yes",
                },
                {
                    "part_number": "PN-BOLT-10",
                    "product_name": "Mounting Bolt M10",
                    "quantity": "8",
                    "uom": "3",  # unit code, NOT Name!
                    "is_serial_mandatory": "No",
                },
            ],
        },
        headers=headers,
    )
    assert blocked.status_code == 422
    assert "Units of Measure" in blocked.json()["detail"]
    assert client.get("/api/v1/kit-installation/boms", headers=headers).json() == []

    # Valid import using exact InvUnit.name succeeds
    res = client.post(
        "/api/v1/kit-installation/boms/import",
        json={
            "bom_code": "BOM-IMP-01",
            "bom_name": "Imported Kit",
            "bom_uom": "Kit",
            "auto_create_products": True,
            "rows": [
                {
                    "part_number": "PN-MTR-100",
                    "product_name": "Hub Motor 2kW",
                    "serial_number": "MTR-SN-01",
                    "quantity": "1",
                    "uom": "Numbers",
                    "is_serial_mandatory": "Yes",
                },
                {
                    "part_number": "PN-BOLT-10",
                    "product_name": "Mounting Bolt M10",
                    "serial_number": "",
                    "quantity": "8",
                    "uom": "numbers",
                    "is_serial_mandatory": "No",
                },
            ],
        },
        headers=headers,
    )
    assert res.status_code == 200, res.text
    summary = res.json()
    assert summary["boms_created"] == 1
    assert summary["lines_imported"] == 2
    assert summary["created_count"] == 2

    boms = client.get("/api/v1/kit-installation/boms", headers=headers).json()
    assert len(boms) == 1
    assert boms[0]["line_count"] == 2
    assert boms[0]["mandatory_serial_count"] == 1
    assert boms[0]["lines"][1]["uom"] == "Numbers"


def test_installation_record_crud_upload_and_mandatory_serial(client, db):
    headers = _auth_headers(db)
    _seed_units(db)

    # Create a BOM with 1 mandatory serial component
    bom = client.post(
        "/api/v1/kit-installation/boms",
        json={
            "bom_code": "BOM-INST-01",
            "name": "Dhoor 120 Kit",
            "uom": "Kit",
            "lines": [
                {
                    "part_number": "PN-MCU-01",
                    "product_name": "MCU Controller",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                    "sort_order": 0,
                }
            ],
        },
        headers=headers,
    ).json()

    # Upload PRIR Form & Final Quality Check List
    prir_up = client.post(
        "/api/v1/kit-installation/installations/upload?doc_type=prir_form",
        files={"file": ("prir.pdf", b"%PDF-1.4 test", "application/pdf")},
        headers=headers,
    )
    assert prir_up.status_code == 200, prir_up.text
    prir_data = prir_up.json()

    qc_up = client.post(
        "/api/v1/kit-installation/installations/upload?doc_type=final_qc",
        files={"file": ("final_qc.pdf", b"%PDF-1.4 qc", "application/pdf")},
        headers=headers,
    )
    assert qc_up.status_code == 200, qc_up.text
    qc_data = qc_up.json()

    # Attempting COMPLETED without mandatory serial number is blocked (422)
    blocked = client.post(
        "/api/v1/kit-installation/installations",
        json={
            "status": "COMPLETED",
            "bom_id": bom["id"],
            "customer_name": "Ramesh Kumar",
            "components": [
                {
                    "part_number": "PN-MCU-01",
                    "product_name": "MCU Controller",
                    "serial_number": "",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                }
            ],
        },
        headers=headers,
    )
    assert blocked.status_code == 422

    # Create SCHEDULED installation with all Customer & Vehicle details
    created_res = client.post(
        "/api/v1/kit-installation/installations",
        json={
            "status": "SCHEDULED",
            "bom_id": bom["id"],
            "invoice_number": "INV-2026-088",
            "customer_name": "Ramesh Kumar",
            "contact_number": "9876543210",
            "product_name": "Dhoor 120 Kit",
            "vehicle_model": "Ape E-City",
            "vehicle_year": "2025",
            "installation_scheduled": "2026-12-22",
            "chassis_number": "CHS-998877",
            "engine_number": "ENG-112233",
            "kit_number": "KIT-4455",
            "retro_fitment_centre": "Chennai Hub",
            "installation_completed_on": "2026-12-23",
            "odometer_reading": "15200",
            "prir_form_url": prir_data["url"],
            "prir_form_name": prir_data["filename"],
            "final_qc_url": qc_data["url"],
            "final_qc_name": qc_data["filename"],
            "components": [
                {
                    "part_number": "PN-MCU-01",
                    "product_name": "MCU Controller",
                    "serial_number": "SN-MCU-9001",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                }
            ],
        },
        headers=headers,
    )
    assert created_res.status_code == 201, created_res.text
    inst = created_res.json()
    assert inst["installation_number"].startswith("INST-")
    assert inst["invoice_number"] == "INV-2026-088"
    assert inst["customer_name"] == "Ramesh Kumar"
    assert inst["contact_number"] == "9876543210"
    assert inst["product_name"] == "Dhoor 120 Kit"
    assert inst["vehicle_model"] == "Ape E-City"
    assert inst["vehicle_year"] == "2025"
    assert inst["installation_scheduled"] == "2026-12-22"
    assert inst["chassis_number"] == "CHS-998877"
    assert inst["engine_number"] == "ENG-112233"
    assert inst["kit_number"] == "KIT-4455"
    assert inst["retro_fitment_centre"] == "Chennai Hub"
    assert inst["installation_completed_on"] == "2026-12-23"
    assert inst["odometer_reading"] == "15200"
    assert inst["prir_form_url"] == prir_data["url"]
    assert inst["final_qc_url"] == qc_data["url"]

    # Update to COMPLETED with serial number present
    upd_res = client.put(
        f"/api/v1/kit-installation/installations/{inst['id']}",
        json={"status": "COMPLETED"},
        headers=headers,
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["status"] == "COMPLETED"

    # List & Delete
    lst = client.get("/api/v1/kit-installation/installations", headers=headers)
    assert lst.status_code == 200
    assert len(lst.json()) == 1

    dlt = client.delete(
        f"/api/v1/kit-installation/installations/{inst['id']}", headers=headers
    )
    assert dlt.status_code == 204


def test_installation_status_pills_crud_and_counts(client, db):
    headers = _auth_headers(db)

    # Create two status pills
    s1 = client.post(
        "/api/v1/kit-installation/stages",
        json={
            "key": "scheduled",
            "label": "Scheduled",
            "color": "#2563EB",
            "order_index": 0,
            "enabled": True,
            "is_completed": False,
        },
        headers=headers,
    )
    assert s1.status_code == 201, s1.text

    s2 = client.post(
        "/api/v1/kit-installation/stages",
        json={
            "key": "qc_done",
            "label": "QC Done",
            "color": "#059669",
            "order_index": 1,
            "enabled": True,
            "is_completed": True,
        },
        headers=headers,
    )
    assert s2.status_code == 201, s2.text

    # Create an installation in 'scheduled' status
    inst = client.post(
        "/api/v1/kit-installation/installations",
        json={
            "status": "scheduled",
            "customer_name": "Pill Test Customer",
            "components": [
                {
                    "part_number": "PN-1",
                    "product_name": "Battery",
                    "serial_number": "",
                    "quantity": 1,
                    "uom": "Numbers",
                    "is_serial_mandatory": True,
                }
            ],
        },
        headers=headers,
    )
    assert inst.status_code == 201, inst.text
    inst_id = inst.json()["id"]

    # Verify stage counts reflect the created installation
    stages = client.get("/api/v1/kit-installation/stages", headers=headers).json()
    assert len(stages) == 2
    assert stages[0]["count"] == 1
    assert stages[1]["count"] == 0

    # Moving to 'qc_done' (is_completed=True) without serial number is blocked (422)
    blocked = client.put(
        f"/api/v1/kit-installation/installations/{inst_id}",
        json={"status": "qc_done"},
        headers=headers,
    )
    assert blocked.status_code == 422

    # Update stage label & delete
    upd_s = client.put(
        f"/api/v1/kit-installation/stages/{s2.json()['id']}",
        json={"label": "Completed & QC"},
        headers=headers,
    )
    assert upd_s.status_code == 200
    assert upd_s.json()["label"] == "Completed & QC"

    del_s = client.delete(
        f"/api/v1/kit-installation/stages/{s2.json()['id']}", headers=headers
    )
    assert del_s.status_code == 204


def test_sales_order_vehicle_lookup_only_confirmed_and_roundtrip(client, db):
    headers = _auth_headers(db)

    q_draft = SalesQuotation(
        quote_no="QT-001",
        status=SalesQuoteStatus.DRAFT,
        customer_name="Draft Quote Customer",
        quote_date=date(2026, 12, 1),
        expiry_date=date(2026, 12, 31),
        vehicle_number="TN-QUOTE-01",
    )
    q_invoiced = SalesQuotation(
        quote_no="QT-002",
        order_no="SO-002",
        invoice_no="INV-002",
        status=SalesQuoteStatus.INVOICED,
        customer_name="Invoiced Customer",
        quote_date=date(2026, 12, 1),
        expiry_date=date(2026, 12, 31),
        vehicle_number="TN-INV-02",
    )
    q_so = SalesQuotation(
        quote_no="QT-003",
        order_no="SO-2026-003",
        status=SalesQuoteStatus.CONFIRMED,
        customer_name="Sales Order Customer",
        customer_phone="9988776655",
        quote_date=date(2026, 12, 1),
        expiry_date=date(2026, 12, 31),
        vehicle_number="TN-SO-03",
        chassis_number="CHS-SO-99",
        vehicle_year="2025",
    )
    q_so.lines.append(SalesQuotationLine(product_name="Dhoor 120 Kit", qty=1, unit_price=1000))
    db.add_all([q_draft, q_invoiced, q_so])
    db.commit()
    db.refresh(q_so)

    res = client.get("/api/v1/kit-installation/sales-orders/vehicles", headers=headers)
    assert res.status_code == 200, res.text
    vehicles = res.json()
    assert len(vehicles) == 1
    assert vehicles[0]["vehicle_number"] == "TN-SO-03"
    assert vehicles[0]["sales_order_id"] == q_so.id
    assert vehicles[0]["order_no"] == "SO-2026-003"
    assert vehicles[0]["customer_name"] == "Sales Order Customer"
    assert vehicles[0]["contact_number"] == "9988776655"
    assert vehicles[0]["product_name"] == "Dhoor 120 Kit"
    assert vehicles[0]["chassis_number"] == "CHS-SO-99"
    assert vehicles[0]["vehicle_year"] == "2025"

    # DB round-trip for vehicle_number & sales_order_id on KitInstallationRecord
    created = client.post(
        "/api/v1/kit-installation/installations",
        json={
            "status": "SCHEDULED",
            "sales_order_id": q_so.id,
            "vehicle_number": "TN-SO-03",
            "invoice_number": "SO-2026-003",
            "customer_name": "Sales Order Customer",
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    inst = created.json()
    assert inst["vehicle_number"] == "TN-SO-03"
    assert inst["sales_order_id"] == q_so.id

    fetched = client.get(
        f"/api/v1/kit-installation/installations/{inst['id']}", headers=headers
    ).json()
    assert fetched["vehicle_number"] == "TN-SO-03"
    assert fetched["sales_order_id"] == q_so.id


def test_kit_vehicle_models_crud(client, db):
    headers = _auth_headers(db)

    res = client.post(
        "/api/v1/kit-installation/vehicle-models",
        json={"name": "Piaggio Ape Xtra", "make": "Piaggio", "is_active": True},
        headers=headers,
    )
    assert res.status_code == 201, res.text
    vm = res.json()
    assert vm["name"] == "Piaggio Ape Xtra"
    assert vm["make"] == "Piaggio"

    dup = client.post(
        "/api/v1/kit-installation/vehicle-models",
        json={"name": "piaggio ape xtra"},
        headers=headers,
    )
    assert dup.status_code == 409

    upd = client.put(
        f"/api/v1/kit-installation/vehicle-models/{vm['id']}",
        json={"is_active": False},
        headers=headers,
    )
    assert upd.status_code == 200
    assert upd.json()["is_active"] is False

    active_only = client.get(
        "/api/v1/kit-installation/vehicle-models?is_active=true", headers=headers
    ).json()
    assert active_only == []

    dlt = client.delete(
        f"/api/v1/kit-installation/vehicle-models/{vm['id']}", headers=headers
    )
    assert dlt.status_code == 204


def test_sales_order_item_wise_allocated_serials(client, db):
    headers = _auth_headers(db)

    item_a = InvItem(sku="ITEM-A", name="X Jet 180", item_type="GOODS")
    item_b = InvItem(sku="ITEM-B", name="Charger Unit", item_type="GOODS")
    db.add_all([item_a, item_b])
    db.commit()
    db.refresh(item_a)
    db.refresh(item_b)

    so = SalesQuotation(
        quote_no="QT-ITEM-01",
        order_no="SO-ITEM-01",
        status=SalesQuoteStatus.CONFIRMED,
        customer_name="Item Wise Customer",
        quote_date=date(2026, 12, 1),
        expiry_date=date(2026, 12, 31),
        vehicle_number="TN66P7023",
    )
    so.lines.append(
        SalesQuotationLine(
            item_id=item_a.id,
            product_name="X Jet 180",
            qty=2,
            unit_price=1000,
            serial_numbers="KIT-A1, KIT-A2",
        )
    )
    so.lines.append(
        SalesQuotationLine(
            item_id=item_b.id,
            product_name="Charger Unit",
            qty=1,
            unit_price=500,
            serial_numbers="CHG-B1",
        )
    )
    db.add(so)
    db.commit()
    db.refresh(so)

    # Also allocate an InvSerial directly via sales_order_id for item_a
    db.add(
        InvSerial(
            item_id=item_a.id,
            serial_no="KIT-A3",
            status=InvSerialStatus.SOLD,
            sales_order_id=so.id,
        )
    )
    db.commit()

    res = client.get("/api/v1/kit-installation/sales-orders/vehicles", headers=headers)
    assert res.status_code == 200, res.text
    vehicles = res.json()
    assert len(vehicles) == 1
    items = vehicles[0]["items"]
    assert len(items) == 2

    by_name = {it["product_name"]: it for it in items}
    assert by_name["X Jet 180"]["serial_numbers"] == ["KIT-A1", "KIT-A2", "KIT-A3"]
    assert by_name["Charger Unit"]["serial_numbers"] == ["CHG-B1"]
