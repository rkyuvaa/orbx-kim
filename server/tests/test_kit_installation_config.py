"""Tests for KIT Installation Configuration: Products, BOM Templates, and Import."""

from app.core.security import create_access_token
from app.models.enums import UserRole
from app.models.inventory import InvItem
from tests.conftest import make_user


def _auth_headers(db) -> dict:
    user = make_user("kitadmin@example.com", UserRole.ADMIN, "Kit Admin")
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(str(user.id), user.role.value)
    return {"Authorization": f"Bearer {token}"}


def test_kit_product_crud_and_inventory_link(client, db):
    headers = _auth_headers(db)

    inv_item = InvItem(sku="INV-CTRL-01", name="Motor Controller 48V", item_type="GOODS")
    db.add(inv_item)
    db.commit()
    db.refresh(inv_item)

    # Create product linked to inventory item with mandatory serial number
    res = client.post(
        "/api/v1/kit-installation/products",
        json={
            "part_number": "PN-CTRL-01",
            "name": "Motor Controller 48V",
            "serial_number": "SN-CTRL-REF",
            "uom": "PCS",
            "is_serial_mandatory": True,
            "inv_item_id": inv_item.id,
        },
        headers=headers,
    )
    assert res.status_code == 201, res.text
    created = res.json()
    assert created["part_number"] == "PN-CTRL-01"
    assert created["is_serial_mandatory"] is True
    assert created["inv_item_id"] == inv_item.id
    assert created["inv_item_sku"] == "INV-CTRL-01"

    # Duplicate part number rejected
    dup = client.post(
        "/api/v1/kit-installation/products",
        json={"part_number": "PN-CTRL-01", "name": "Dup", "uom": "PCS"},
        headers=headers,
    )
    assert dup.status_code == 409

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

    p1 = client.post(
        "/api/v1/kit-installation/products",
        json={
            "part_number": "PN-BAT-01",
            "name": "Lithium Battery Pack",
            "uom": "NOS",
            "is_serial_mandatory": True,
        },
        headers=headers,
    ).json()

    res = client.post(
        "/api/v1/kit-installation/boms",
        json={
            "bom_code": "BOM-3W-01",
            "name": "3W EV Retrofit Kit",
            "uom": "KIT",
            "version": "1.0",
            "is_active": True,
            "lines": [
                {
                    "product_id": p1["id"],
                    "part_number": "PN-BAT-01",
                    "product_name": "Lithium Battery Pack",
                    "serial_number": "BAT-2026-001",
                    "quantity": 1,
                    "uom": "NOS",
                    "is_serial_mandatory": True,
                    "sort_order": 0,
                },
                {
                    "part_number": "PN-WIRE-02",
                    "product_name": "HV Wiring Harness",
                    "quantity": 2.5,
                    "uom": "MTR",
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
                    "uom": "NOS",
                    "is_serial_mandatory": True,
                    "sort_order": 0,
                },
                {
                    "part_number": "PN-WIRE-02",
                    "product_name": "HV Wiring Harness",
                    "quantity": 3,
                    "uom": "MTR",
                    "is_serial_mandatory": True,
                    "sort_order": 1,
                },
            ]
        },
        headers=headers,
    )
    assert upd.status_code == 200
    assert upd.json()["mandatory_serial_count"] == 2


def test_bom_import_single_and_multi_bom(client, db):
    headers = _auth_headers(db)

    res = client.post(
        "/api/v1/kit-installation/boms/import",
        json={
            "bom_code": "BOM-IMP-01",
            "bom_name": "Imported Kit",
            "bom_uom": "KIT",
            "auto_create_products": True,
            "rows": [
                {
                    "part_number": "PN-MTR-100",
                    "product_name": "Hub Motor 2kW",
                    "serial_number": "MTR-SN-01",
                    "quantity": "1",
                    "uom": "PCS",
                    "is_serial_mandatory": "Yes",
                },
                {
                    "part_number": "PN-BOLT-10",
                    "product_name": "Mounting Bolt M10",
                    "serial_number": "",
                    "quantity": "8",
                    "uom": "NOS",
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
    assert summary["created_count"] == 2  # auto-created 2 products

    boms = client.get("/api/v1/kit-installation/boms", headers=headers).json()
    assert len(boms) == 1
    assert boms[0]["line_count"] == 2
    assert boms[0]["mandatory_serial_count"] == 1

    products = client.get("/api/v1/kit-installation/products", headers=headers).json()
    assert len(products) == 2
