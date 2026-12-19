"""Tests for KIT Installation Configuration: Products, BOM Templates, and Import."""

from app.core.security import create_access_token
from app.models.enums import UserRole
from app.models.inventory import InvItem, InvUnit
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
