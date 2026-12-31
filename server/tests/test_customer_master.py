from app.core.security import create_access_token
from app.models import (
    InvUnit,
    KitInstallationRecord,
    UserRole,
    VSComplaint,
    VSVehicle,
)
from tests.conftest import make_user


def _auth_headers(user) -> dict[str, str]:
    token = create_access_token(str(user.id), user.role.value)
    return {"Authorization": f"Bearer {token}"}


def test_sales_auto_updates_customer_master_with_vehicle_install_and_service(client, db):
    admin = make_user("custmaster@test.com", UserRole.ADMIN, "Admin")
    db.add(admin)
    unit = InvUnit(name="Nos", code="NOS")
    db.add(unit)
    db.commit()

    headers = _auth_headers(admin)

    # 1. Create a Sale -> automatically creates CustomerMaster & CustomerVehicle
    q_resp = client.post(
        "/api/v1/sales/quotations",
        json={
            "customer_name": "Arun Kumar",
            "customer_phone": "9876500001",
            "customer_address": "42 Anna Salai",
            "city": "Chennai",
            "pin_code": "600002",
            "vehicle_number": "TN01AB1001",
            "chassis_number": "CHAS-1001",
            "vehicle_year": "2026",
            "lines": [{"product_name": "EV Kit", "qty": 1, "unit_id": unit.id, "unit_price": 50000.0}],
        },
        headers=headers,
    )
    assert q_resp.status_code == 201, q_resp.text
    q_data = q_resp.json()
    assert q_data["customer_id"] is not None
    cust_id = q_data["customer_id"]

    # Confirm as INVOICED -> updates latest_invoice_no on CustomerMaster
    inv_resp = client.post(
        f"/api/v1/sales/quotations/{q_data['id']}/status",
        json={"status": "INVOICED"},
        headers=headers,
    )
    assert inv_resp.status_code == 200, inv_resp.text
    invoice_no = inv_resp.json()["invoice_no"]
    assert invoice_no is not None

    # 2. Add a linked KIT Installation & Vehicle Service work order
    inst = KitInstallationRecord(
        installation_number="INST-0001",
        status="COMPLETED",
        sales_order_id=q_data["id"],
        customer_name="Arun Kumar",
        contact_number="9876500001",
        vehicle_number="TN01AB1001",
        chassis_number="CHAS-1001",
        invoice_number=invoice_no,
        product_name="EV Kit",
    )
    vs_veh = VSVehicle(
        vehicle_number="TN01AB1001",
        chassis_number="CHAS-1001",
        owner_name="Arun Kumar",
        owner_phone="9876500001",
        qr_token="qr-test-1001",
    )
    db.add_all([inst, vs_veh])
    db.flush()

    vs_comp = VSComplaint(
        complaint_no="WO-0001",
        vehicle_id=vs_veh.id,
        description="First periodic service",
        reported_by="Arun Kumar",
        reported_phone="9876500001",
    )
    db.add(vs_comp)
    db.commit()

    # 3. Verify CustomerMaster list & detail endpoints
    list_resp = client.get("/api/v1/customer-masters", headers=headers)
    assert list_resp.status_code == 200
    rows = list_resp.json()
    assert len(rows) == 1
    assert rows[0]["customer_name"] == "Arun Kumar"
    assert rows[0]["phone_number"] == "9876500001"
    assert rows[0]["city"] == "Chennai"
    assert rows[0]["pin_code"] == "600002"
    assert rows[0]["vehicle_number"] == "TN01AB1001"
    assert rows[0]["chassis_number"] == "CHAS-1001"
    assert invoice_no in rows[0]["invoice_numbers"]
    assert "INST-0001" in rows[0]["installation_numbers"]
    assert rows[0]["service_count"] == 1

    det_resp = client.get(f"/api/v1/customer-masters/{cust_id}", headers=headers)
    assert det_resp.status_code == 200
    det = det_resp.json()
    assert len(det["invoices"]) == 1
    assert det["invoices"][0]["invoice_no"] == invoice_no
    assert len(det["installations"]) == 1
    assert det["installations"][0]["installation_number"] == "INST-0001"
    assert len(det["service_history"]) == 1
    assert det["service_history"][0]["complaint_no"] == "WO-0001"

    # 4. Second Sale with same phone & new vehicle appends to CustomerVehicle without duplicating CustomerMaster
    q2_resp = client.post(
        "/api/v1/sales/quotations",
        json={
            "customer_name": "Arun Kumar",
            "customer_phone": "9876500001",
            "vehicle_number": "TN01AB2002",
            "chassis_number": "CHAS-2002",
            "lines": [{"product_name": "EV Kit 2", "qty": 1, "unit_price": 60000.0}],
        },
        headers=headers,
    )
    assert q2_resp.status_code == 201
    assert q2_resp.json()["customer_id"] == cust_id

    det2 = client.get(f"/api/v1/customer-masters/{cust_id}", headers=headers).json()
    assert len(det2["vehicles"]) == 2
    assert len(det2["invoices"]) == 2
