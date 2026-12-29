import uuid

from app.models import UserRole
from app.models.vehicle_service import VSComplaint, VSTechnicianAdvice, VSVehicle
from tests.conftest import auth_headers, login, make_user


def test_technician_advice_crud_assigns_persistent_serial_numbers(client, db):
    user = make_user("technician-advice@kim.com", UserRole.ADMIN)
    vehicle = VSVehicle(
        vehicle_number="ADVICE-001",
        owner_name="Test Owner",
        owner_phone="1234567890",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([user, vehicle])
    db.flush()
    complaint = VSComplaint(
        complaint_no="VS-ADVICE-001",
        vehicle_id=vehicle.id,
        reported_by="Test Owner",
        reported_phone="1234567890",
        description="Technician advice test",
    )
    other_complaint = VSComplaint(
        complaint_no="VS-ADVICE-002",
        vehicle_id=vehicle.id,
        reported_by="Test Owner",
        reported_phone="1234567890",
        description="Second work order",
    )
    db.add_all([complaint, other_complaint])
    db.commit()
    headers = auth_headers(login(client, email=user.email))
    base_url = f"/api/v1/vehicle-service/complaints/{complaint.id}/technician-advice"
    blocked_create = client.post(
        base_url,
        json={"issue_to_resolve": "Must remain blocked"},
        headers=headers,
    )
    assert blocked_create.status_code == 409
    assigned = client.patch(
        f"/api/v1/vehicle-service/complaints/{complaint.id}",
        json={"assigned_to_id": user.id},
        headers=headers,
    )
    assert assigned.status_code == 200, assigned.text

    assert client.get(base_url, headers=headers).json() == []
    other_url = f"/api/v1/vehicle-service/complaints/{other_complaint.id}/technician-advice"
    assert client.get(other_url, headers=headers).json() == []

    created = client.post(
        base_url,
        json={"issue_to_resolve": "Inspect the battery connector"},
        headers=headers,
    )
    assert created.status_code == 201, created.text
    advice = created.json()
    assert advice["serial_number"] == "TA-0001"
    assert advice["issue_to_resolve"] == "Inspect the battery connector"

    updated = client.patch(
        f"{base_url}/{advice['id']}",
        json={"issue_to_resolve": "Inspect and secure the battery connector"},
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["serial_number"] == "TA-0001"
    assert updated.json()["issue_to_resolve"] == "Inspect and secure the battery connector"

    db.expire_all()
    saved = db.get(VSTechnicianAdvice, advice["id"])
    assert saved is not None
    assert saved.issue_to_resolve == "Inspect and secure the battery connector"

    deleted = client.delete(f"{base_url}/{advice['id']}", headers=headers)
    assert deleted.status_code == 200, deleted.text

    next_entry = client.post(
        base_url,
        json={"issue_to_resolve": "Check the brake cable"},
        headers=headers,
    )
    assert next_entry.status_code == 201, next_entry.text
    assert next_entry.json()["serial_number"] == "TA-0002"

    wrong_work_order = client.patch(
        f"{other_url}/{next_entry.json()['id']}",
        json={"issue_to_resolve": "Cross-work-order update"},
        headers=headers,
    )
    assert wrong_work_order.status_code == 404

    split_created = client.post(
        base_url,
        json={
            "customer_voice": "Battery drains quickly on hills",
            "technician_voice": "Replace degraded cell module #3",
        },
        headers=headers,
    )
    assert split_created.status_code == 201, split_created.text
    split_data = split_created.json()
    assert split_data["customer_voice"] == "Battery drains quickly on hills"
    assert split_data["technician_voice"] == "Replace degraded cell module #3"
    assert split_data["issue_to_resolve"] == "Battery drains quickly on hills"

    split_updated = client.patch(
        f"{base_url}/{split_data['id']}",
        json={
            "customer_voice": "Battery drains quickly",
            "technician_voice": "Replaced cell module #3 and balanced pack",
        },
        headers=headers,
    )
    assert split_updated.status_code == 200, split_updated.text
    assert split_updated.json()["customer_voice"] == "Battery drains quickly"
    assert split_updated.json()["technician_voice"] == "Replaced cell module #3 and balanced pack"

    db.expire_all()
    saved_split = db.get(VSTechnicianAdvice, split_data["id"])
    assert saved_split is not None
    assert saved_split.customer_voice == "Battery drains quickly"
    assert saved_split.technician_voice == "Replaced cell module #3 and balanced pack"

    listed = client.get(base_url, headers=headers)
    assert listed.status_code == 200
    assert any(
        item["id"] == split_data["id"]
        and item["customer_voice"] == "Battery drains quickly"
        and item["technician_voice"] == "Replaced cell module #3 and balanced pack"
        for item in listed.json()
    )

    blank_rejected = client.post(
        base_url,
        json={"customer_voice": "   ", "technician_voice": ""},
        headers=headers,
    )
    assert blank_rejected.status_code == 422

    # Verify mark as done (is_completed) and completion percentage on complaint
    assert split_data["is_completed"] is False
    assert split_data["completed_at"] is None

    marked_done = client.patch(
        f"{base_url}/{split_data['id']}",
        json={"is_completed": True},
        headers=headers,
    )
    assert marked_done.status_code == 200, marked_done.text
    assert marked_done.json()["is_completed"] is True
    assert marked_done.json()["completed_at"] is not None

    # Currently 2 lines exist (next_entry + split_data), 1 of 2 is completed => 50%
    detail = client.get(f"/api/v1/vehicle-service/complaints/{complaint.id}", headers=headers)
    assert detail.status_code == 200, detail.text
    assert detail.json()["complaints_total"] == 2
    assert detail.json()["complaints_completed"] == 1
    assert detail.json()["complaints_completion_pct"] == 50

    # Add 3 more lines => 1 of 5 completed => 20%
    for idx in range(3):
        extra = client.post(
            base_url,
            json={"customer_voice": f"Extra issue {idx + 1}"},
            headers=headers,
        )
        assert extra.status_code == 201, extra.text

    complaints_list = client.get("/api/v1/vehicle-service/complaints", headers=headers)
    assert complaints_list.status_code == 200, complaints_list.text
    row = next(item for item in complaints_list.json() if item["id"] == complaint.id)
    assert row["complaints_total"] == 5
    assert row["complaints_completed"] == 1
    assert row["complaints_completion_pct"] == 20

    # Unmark done => 0 of 5 => 0%
    unmarked = client.patch(
        f"{base_url}/{split_data['id']}",
        json={"is_completed": False},
        headers=headers,
    )
    assert unmarked.status_code == 200
    assert unmarked.json()["is_completed"] is False
    assert unmarked.json()["completed_at"] is None

    detail_after_unmark = client.get(f"/api/v1/vehicle-service/complaints/{complaint.id}", headers=headers)
    assert detail_after_unmark.json()["complaints_completion_pct"] == 0


def test_only_admin_can_delete_any_work_order(client, db):
    admin = make_user("vs-del-admin@kim.com", UserRole.ADMIN)
    staff = make_user("vs-del-staff@kim.com", UserRole.SALES_EXECUTIVE)
    vehicle = VSVehicle(
        vehicle_number="DEL-001",
        owner_name="Test Owner",
        owner_phone="1234567890",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([admin, staff, vehicle])
    db.flush()

    unassigned_complaint = VSComplaint(
        complaint_no="VS-DEL-001",
        vehicle_id=vehicle.id,
        reported_by="Test Owner",
        reported_phone="1234567890",
        description="Unassigned work order",
    )
    db.add(unassigned_complaint)
    db.commit()

    staff_headers = auth_headers(login(client, email=staff.email))
    forbidden = client.delete(
        f"/api/v1/vehicle-service/complaints/{unassigned_complaint.id}",
        headers=staff_headers,
    )
    assert forbidden.status_code == 403

    from datetime import date
    from app.models.inventory import InvIssue
    from app.models.vehicle_service import VSCustomerFeedback

    feedback = VSCustomerFeedback(
        complaint_id=unassigned_complaint.id,
        rating=5,
        comment="Great",
    )
    inv_issue = InvIssue(
        issue_number=f"ISS-{uuid.uuid4().hex[:8]}",
        complaint_id=unassigned_complaint.id,
        vehicle_id=vehicle.id,
        issue_date=date.today(),
    )
    db.add_all([feedback, inv_issue])
    db.commit()

    admin_headers = auth_headers(login(client, email=admin.email))
    deleted = client.delete(
        f"/api/v1/vehicle-service/complaints/{unassigned_complaint.id}",
        headers=admin_headers,
    )
    assert deleted.status_code == 200, deleted.text
    assert db.get(VSComplaint, unassigned_complaint.id) is None


def test_unknown_vehicle_number_resolves_and_syncs_from_kit(client, db):
    from app.models.crm_dropdown_option import CrmDropdownOption
    from app.models.vehicle_service import VSKit

    admin = make_user("vs-veh-sync@kim.com", UserRole.ADMIN)
    kit = VSKit(
        kit_number="PENDING TO UPDATE",
        kit_name="X JET 180",
        customer_name="Syed Aswaq",
        vehicle_number="KA03AB2576",
        is_active=True,
    )
    source_opt = CrmDropdownOption(
        category="source",
        label="Direct",
        value="STAFF",
        order_index=1,
        is_active=True,
    )
    db.add_all([admin, kit, source_opt])
    db.flush()

    stale_vehicle = VSVehicle(
        vehicle_number="UNKNOWN",
        kit_id=kit.id,
        owner_name="Syed Aswaq",
        owner_phone="0000000000",
        qr_token=uuid.uuid4().hex,
    )
    db.add(stale_vehicle)
    db.flush()

    existing_complaint = VSComplaint(
        complaint_no="JC-BLR-0001",
        vehicle_id=stale_vehicle.id,
        reported_by="Syed Aswaq",
        reported_phone="0000000000",
        description="Test",
    )
    db.add(existing_complaint)
    db.commit()

    headers = auth_headers(login(client, email=admin.email))
    detail = client.get(f"/api/v1/vehicle-service/complaints/{existing_complaint.id}", headers=headers)
    assert detail.status_code == 200, detail.text
    assert detail.json()["vehicle_number"] == "KA03AB2576"

    # Creating a new complaint for the kit also syncs the stale VSVehicle.vehicle_number
    created = client.post(
        "/api/v1/vehicle-service/complaints",
        json={
            "kit_id": kit.id,
            "vehicle_id": stale_vehicle.id,
            "vehicle_number": "KA03AB2576",
            "reported_by": "Syed Aswaq",
            "reported_phone": "0000000000",
            "source": "STAFF",
            "category": "OTHER",
            "severity": "MEDIUM",
            "description": "Follow-up",
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    assert created.json()["vehicle_number"] == "KA03AB2576"
    db.expire_all()
    assert db.get(VSVehicle, stale_vehicle.id).vehicle_number == "KA03AB2576"


def test_vs_services_catalog_and_service_costs_with_tax(client, db):
    from app.models.vehicle_service import VSServiceCatalog

    admin = make_user("vs-svc-admin@kim.com", UserRole.ADMIN)
    vehicle = VSVehicle(
        vehicle_number="SVC-001",
        owner_name="Test Owner",
        owner_phone="1234567890",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([admin, vehicle])
    db.flush()
    complaint = VSComplaint(
        complaint_no="VS-SVC-001",
        vehicle_id=vehicle.id,
        assigned_to_id=admin.id,
        reported_by="Test Owner",
        reported_phone="1234567890",
        description="Service catalog test",
    )
    db.add(complaint)
    db.commit()

    headers = auth_headers(login(client, email=admin.email))

    # Create service in catalog
    svc_res = client.post(
        "/api/v1/vehicle-service/services",
        json={"name": "General Inspection", "rate": 500, "tax_pct": 18},
        headers=headers,
    )
    assert svc_res.status_code == 201, svc_res.text
    svc = svc_res.json()
    assert svc["name"] == "General Inspection"
    assert svc["rate"] == 500.0
    assert svc["tax_pct"] == 18.0

    # Update service
    upd_res = client.patch(
        f"/api/v1/vehicle-service/services/{svc['id']}",
        json={"rate": 600, "tax_pct": 12},
        headers=headers,
    )
    assert upd_res.status_code == 200, upd_res.text
    assert upd_res.json()["rate"] == 600.0
    assert upd_res.json()["tax_pct"] == 12.0

    # Add service cost line to complaint with tax
    cost_res = client.post(
        f"/api/v1/vehicle-service/complaints/{complaint.id}/costs",
        json={"item_name": "General Inspection", "quantity": 1, "unit_price": 600, "tax_pct": 12},
        headers=headers,
    )
    assert cost_res.status_code == 201, cost_res.text
    cost = cost_res.json()
    assert cost["tax_pct"] == 12.0
    assert cost["total_price"] == 672.0

    # Delete service from catalog
    del_res = client.delete(f"/api/v1/vehicle-service/services/{svc['id']}", headers=headers)
    assert del_res.status_code == 204
    db.expire_all()
    assert db.get(VSServiceCatalog, svc["id"]) is None


def test_kit_vehicle_number_overrides_stale_test_vehicle_number(client, db):
    from app.models.crm_dropdown_option import CrmDropdownOption
    from app.models.vehicle_service import VSKit

    admin = make_user("vs-kit-override@kim.com", UserRole.ADMIN)
    kit = VSKit(
        kit_number="KIM101020726A100006",
        kit_name="X JET 180",
        customer_name="D PUTTASWAMY",
        vehicle_number="KA05AH8444",
        is_active=True,
    )
    source_opt = CrmDropdownOption(
        category="source",
        label="Direct",
        value="STAFF",
        order_index=1,
        is_active=True,
    )
    db.add_all([admin, kit, source_opt])
    db.flush()

    old_test_vehicle = VSVehicle(
        vehicle_number="TN66P7024",
        kit_id=kit.id,
        owner_name="D PUTTASWAMY",
        owner_phone="0000000000",
        qr_token=uuid.uuid4().hex,
    )
    db.add(old_test_vehicle)
    db.commit()

    headers = auth_headers(login(client, email=admin.email))
    created = client.post(
        "/api/v1/vehicle-service/complaints",
        json={
            "kit_id": kit.id,
            "vehicle_id": old_test_vehicle.id,
            "vehicle_number": "KA05AH8444",
            "reported_by": "D PUTTASWAMY",
            "reported_phone": "0000000000",
            "source": "STAFF",
            "category": "BREAKDOWN",
            "severity": "MEDIUM",
            "description": "Test",
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    assert created.json()["vehicle_number"] == "KA05AH8444"
    db.expire_all()
    assert db.get(VSVehicle, old_test_vehicle.id).vehicle_number == "KA05AH8444"


def test_create_draft_spare_issue_from_work_order(client, db):
    from datetime import date
    from app.models.inventory import InvItem, InvLocation, InvStore

    admin = make_user("spare-draft@kim.com", UserRole.ADMIN)
    store = InvStore(name="Main Store", code="MAIN-SPARE")
    db.add_all([admin, store])
    db.flush()
    loc = InvLocation(store_id=store.id, name="Default Bin", code="DEF-SPARE", is_default=True)
    item = InvItem(sku="SPARE-001", name="Brake Pad")
    vehicle = VSVehicle(
        vehicle_number="KA01SP0001",
        owner_name="Spare Owner",
        owner_phone="9999999999",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([loc, item, vehicle])
    db.flush()
    complaint = VSComplaint(
        complaint_no="VS-SPARE-001",
        vehicle_id=vehicle.id,
        reported_by="Spare Owner",
        reported_phone="9999999999",
        description="Brake pad replacement",
    )
    db.add(complaint)
    db.commit()

    headers = auth_headers(login(client, email=admin.email))
    res = client.post(
        "/api/v1/inventory/issues",
        json={
            "complaint_id": complaint.id,
            "issue_date": date.today().isoformat(),
            "lines": [
                {
                    "item_id": item.id,
                    "qty": 1,
                    "unit_cost": 150.0,
                    "batch_no": "",
                    "serial_no": "",
                }
            ],
        },
        headers=headers,
    )
    assert res.status_code == 201, res.text
    data = res.json()
    assert data["status"] == "DRAFT"
    assert len(data["lines"]) == 1
    assert data["lines"][0]["item_id"] == item.id


def test_can_and_iot_data_upload_any_extension_and_locked_when_closed(client, db):
    admin = make_user("can-iot@kim.com", UserRole.ADMIN)
    vehicle = VSVehicle(
        vehicle_number="KA01CI0001",
        owner_name="CAN Owner",
        owner_phone="9876543210",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([admin, vehicle])
    db.flush()
    complaint = VSComplaint(
        complaint_no="VS-CI-001",
        vehicle_id=vehicle.id,
        reported_by="CAN Owner",
        reported_phone="9876543210",
        description="CAN and IoT upload test",
        assigned_to_id=admin.id,
        status="IN_PROGRESS",
    )
    db.add(complaint)
    db.commit()

    headers = auth_headers(login(client, email=admin.email))

    can_res = client.post(
        f"/api/v1/vehicle-service/complaints/{complaint.id}/can-data",
        files={"file": ("trace.blf", b"binary-can-trace", "application/octet-stream")},
        headers=headers,
    )
    assert can_res.status_code == 200, can_res.text
    can_url = can_res.json()["url"]
    assert can_url.endswith(".blf")

    iot_res = client.post(
        f"/api/v1/vehicle-service/complaints/{complaint.id}/iot-data",
        files={"file": ("telemetry.csv", b"ts,val\n1,42\n", "text/csv")},
        headers=headers,
    )
    assert iot_res.status_code == 200, iot_res.text
    iot_url = iot_res.json()["url"]
    assert iot_url.endswith(".csv")

    # Replace while open/in progress
    can_replace = client.post(
        f"/api/v1/vehicle-service/complaints/{complaint.id}/can-data",
        files={"file": ("trace_v2.log", b"updated-can-log", "text/plain")},
        headers=headers,
    )
    assert can_replace.status_code == 200, can_replace.text
    assert can_replace.json()["url"] != can_url

    db.expire_all()
    saved = db.get(VSComplaint, complaint.id)
    assert saved.can_data_collected is True
    assert saved.can_data_url == can_replace.json()["url"]
    assert saved.iot_data_url == iot_url

    # Lock once CLOSED
    saved.status = "CLOSED"
    db.commit()

    locked_can = client.post(
        f"/api/v1/vehicle-service/complaints/{complaint.id}/can-data",
        files={"file": ("trace_v3.bin", b"blocked", "application/octet-stream")},
        headers=headers,
    )
    assert locked_can.status_code == 409

    locked_iot = client.post(
        f"/api/v1/vehicle-service/complaints/{complaint.id}/iot-data",
        files={"file": ("telemetry_v2.json", b"{}", "application/json")},
        headers=headers,
    )
    assert locked_iot.status_code == 409


def test_masters_users_includes_department_names(client, db):
    from app.models.rbac import Department, DepartmentUser

    service_user = make_user("svc-mgr@kim.com", UserRole.ADMIN)
    dept = Department(name="Service", code="SVC")
    db.add_all([service_user, dept])
    db.flush()
    db.add(DepartmentUser(user_id=service_user.id, department_id=dept.id))
    db.commit()

    headers = auth_headers(login(client, email=service_user.email))
    res = client.get("/api/v1/masters/users", headers=headers)
    assert res.status_code == 200, res.text
    matched = [u for u in res.json() if u["id"] == service_user.id]
    assert len(matched) == 1
    assert "Service" in matched[0]["departments"]


def test_service_location_and_custom_service_type_persist(client, db):
    from app.models.crm_dropdown_option import CrmDropdownOption

    admin = make_user("svc-loc@kim.com", UserRole.ADMIN)
    vehicle = VSVehicle(
        vehicle_number="KA01SL0001",
        owner_name="Location Owner",
        owner_phone="9876543211",
        qr_token=uuid.uuid4().hex,
    )
    src_opt = CrmDropdownOption(
        category="source",
        label="Direct",
        value="Direct",
        order_index=0,
        is_active=True,
    )
    db.add_all([admin, vehicle, src_opt])
    db.commit()

    headers = auth_headers(login(client, email=admin.email))
    created = client.post(
        "/api/v1/vehicle-service/complaints",
        json={
            "vehicle_id": vehicle.id,
            "reported_by": "Location Owner",
            "reported_phone": "9876543211",
            "source": "Direct",
            "category": "BREAKDOWN",
            "service_location": "Bangalore Hub",
            "service_type": "AMC",
            "severity": "MEDIUM",
            "description": "Location & custom service type test",
            "assigned_to_id": admin.id,
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    cid = created.json()["id"]
    assert created.json()["service_location"] == "Bangalore Hub"
    assert created.json()["service_type"] == "AMC"

    updated = client.patch(
        f"/api/v1/vehicle-service/complaints/{cid}",
        json={"service_location": "Chennai Hub", "service_type": "Roadside Assistance"},
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["service_location"] == "Chennai Hub"
    assert updated.json()["service_type"] == "Roadside Assistance"

    db.expire_all()
    saved = db.get(VSComplaint, cid)
    assert saved.service_location == "Chennai Hub"
    assert saved.service_type == "Roadside Assistance"


def test_updating_kit_master_does_not_mutate_saved_work_order(client, db):
    from app.models.crm_dropdown_option import CrmDropdownOption
    from app.models.vehicle_service import VSKit

    admin = make_user("kit-immutable@kim.com", UserRole.ADMIN)
    kit = VSKit(
        kit_number="KIT-IMM-01",
        kit_name="X JET 180",
        vehicle_number="KA05ORIG01",
        customer_name="Original Owner",
        customer_phone="9000000001",
        is_active=True,
    )
    src_opt = CrmDropdownOption(
        category="source",
        label="Direct",
        value="Direct",
        order_index=0,
        is_active=True,
    )
    db.add_all([admin, kit, src_opt])
    db.commit()

    headers = auth_headers(login(client, email=admin.email))
    created = client.post(
        "/api/v1/vehicle-service/complaints",
        json={
            "kit_id": kit.id,
            "vehicle_number": "KA05ORIG01",
            "reported_by": "Original Owner",
            "reported_phone": "9000000001",
            "source": "Direct",
            "category": "BREAKDOWN",
            "severity": "MEDIUM",
            "description": "Saved work order",
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    cid = created.json()["id"]
    assert created.json()["vehicle_number"] == "KA05ORIG01"

    kit_patch = client.patch(
        f"/api/v1/vehicle-service/kits/{kit.id}",
        json={"vehicle_number": "KA05NEW99", "customer_name": "Changed Owner"},
        headers=headers,
    )
    assert kit_patch.status_code == 200, kit_patch.text

    fetched = client.get(f"/api/v1/vehicle-service/complaints/{cid}", headers=headers)
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["vehicle_number"] == "KA05ORIG01"
    assert fetched.json()["reported_by"] == "Original Owner"


def test_issuing_serial_spare_to_work_order_tracks_component_history(client, db):
    from datetime import date
    from app.models.inventory import (
        InvIssue,
        InvIssueLine,
        InvItem,
        InvLocation,
        InvSerial,
        InvSerialStatus,
        InvStockBalance,
        InvStore,
    )
    from app.models.vehicle_service import VSComponentHistory, VSVehicleComponent

    admin = make_user("sn-track@kim.com", UserRole.ADMIN)
    store = InvStore(name="SN Store", code="SN-STR")
    db.add_all([admin, store])
    db.flush()
    loc = InvLocation(store_id=store.id, name="SN Bin", code="SN-BIN", is_default=True)
    item = InvItem(sku="BAT-SN-01", name="Lithium Battery Pack", tracking_mode="BY_SERIAL_NUMBER")
    vehicle = VSVehicle(
        vehicle_number="KA01SN0001",
        owner_name="SN Owner",
        owner_phone="9876543212",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([loc, item, vehicle])
    db.flush()

    veh_comp = VSVehicleComponent(
        vehicle_id=vehicle.id,
        component_type="BATTERY",
        component_label="Lithium Battery Pack",
        serial_number="BAT-OLD-001",
        is_active=True,
    )
    bal = InvStockBalance(
        item_id=item.id,
        store_id=store.id,
        location_id=loc.id,
        batch_no="",
        serial_no="BAT-NEW-999",
        qty=1.0,
        reserved_qty=0.0,
        avg_cost=15000.0,
    )
    ser = InvSerial(
        item_id=item.id,
        serial_no="BAT-NEW-999",
        store_id=store.id,
        location_id=loc.id,
        status=InvSerialStatus.IN_STOCK,
    )
    complaint = VSComplaint(
        complaint_no="VS-SN-001",
        vehicle_id=vehicle.id,
        reported_by="SN Owner",
        reported_phone="9876543212",
        description="Battery swap",
        assigned_to_id=admin.id,
    )
    db.add_all([veh_comp, bal, ser, complaint])
    db.flush()

    issue = InvIssue(
        issue_number="IS-SN-001",
        complaint_id=complaint.id,
        vehicle_id=vehicle.id,
        issue_date=date.today(),
        issued_by_id=admin.id,
    )
    db.add(issue)
    db.flush()
    line = InvIssueLine(
        issue_id=issue.id,
        item_id=item.id,
        qty=1.0,
        store_id=store.id,
        location_id=loc.id,
    )
    db.add(line)
    db.commit()

    headers = auth_headers(login(client, email=admin.email))
    res = client.post(
        f"/api/v1/inventory/issues/{issue.id}/mark-done",
        json={
            "store_id": store.id,
            "location_id": loc.id,
            "serial_numbers": {str(line.id): ["BAT-NEW-999"]},
        },
        headers=headers,
    )
    assert res.status_code == 200, res.text
    assert res.json()["lines"][0]["serial_no"] == "BAT-NEW-999"
    assert res.json()["lines"][0]["is_done"] is True

    db.expire_all()
    updated_comp = db.get(VSVehicleComponent, veh_comp.id)
    assert updated_comp.serial_number == "BAT-NEW-999"

    hist = (
        db.query(VSComponentHistory)
        .filter(VSComponentHistory.vehicle_component_id == veh_comp.id)
        .all()
    )
    assert len(hist) == 1
    assert hist[0].old_serial_number == "BAT-OLD-001"
    assert hist[0].new_serial_number == "BAT-NEW-999"
    assert hist[0].complaint_id == complaint.id


def test_component_replacements_dashboard_serial_and_non_serial_and_filters(client, db):
    from datetime import date
    from app.models.inventory import (
        InvIssue,
        InvIssueLine,
        InvItem,
        InvLocation,
        InvSerial,
        InvSerialStatus,
        InvStockBalance,
        InvStore,
    )
    from app.models.vehicle_service import VSVehicleComponent

    admin = make_user("repl-hist@kim.com", UserRole.ADMIN)
    store = InvStore(name="Repl Store", code="REPL-STR")
    db.add_all([admin, store])
    db.flush()
    loc = InvLocation(store_id=store.id, name="Repl Bin", code="REPL-BIN", is_default=True)
    serial_item = InvItem(sku="MOT-SN-01", name="Drive Motor", tracking_mode="BY_SERIAL_NUMBER")
    non_serial_item = InvItem(sku="WIR-NS-01", name="Wiring Kit", tracking_mode="NONE")
    vehicle = VSVehicle(
        vehicle_number="TN66REP001",
        owner_name="Repl Owner",
        owner_phone="9876543213",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([loc, serial_item, non_serial_item, vehicle])
    db.flush()

    veh_comp = VSVehicleComponent(
        vehicle_id=vehicle.id,
        component_type="MOTOR",
        component_label="Drive Motor",
        serial_number="MOT-001",
        is_active=True,
    )
    bal_serial = InvStockBalance(
        item_id=serial_item.id,
        store_id=store.id,
        location_id=loc.id,
        batch_no="",
        serial_no="MOT-025",
        qty=1.0,
        reserved_qty=0.0,
        avg_cost=12000.0,
    )
    ser = InvSerial(
        item_id=serial_item.id,
        serial_no="MOT-025",
        store_id=store.id,
        location_id=loc.id,
        status=InvSerialStatus.IN_STOCK,
    )
    bal_non_serial = InvStockBalance(
        item_id=non_serial_item.id,
        store_id=store.id,
        location_id=loc.id,
        batch_no="",
        serial_no="",
        qty=5.0,
        reserved_qty=0.0,
        avg_cost=500.0,
    )
    complaint = VSComplaint(
        complaint_no="WO-REPL-001",
        vehicle_id=vehicle.id,
        reported_by="Repl Owner",
        reported_phone="9876543213",
        description="Motor and wiring kit replacement",
        assigned_to_id=admin.id,
    )
    db.add_all([veh_comp, bal_serial, ser, bal_non_serial, complaint])
    db.flush()

    issue = InvIssue(
        issue_number="IS-REPL-001",
        complaint_id=complaint.id,
        vehicle_id=vehicle.id,
        issue_date=date.today(),
        issued_by_id=admin.id,
    )
    db.add(issue)
    db.flush()
    l1 = InvIssueLine(issue_id=issue.id, item_id=serial_item.id, qty=1.0, store_id=store.id, location_id=loc.id)
    l2 = InvIssueLine(issue_id=issue.id, item_id=non_serial_item.id, qty=2.0, store_id=store.id, location_id=loc.id)
    db.add_all([l1, l2])
    db.commit()

    headers = auth_headers(login(client, email=admin.email))
    done_res = client.post(
        f"/api/v1/inventory/issues/{issue.id}/mark-done",
        json={
            "store_id": store.id,
            "location_id": loc.id,
            "serial_numbers": {str(l1.id): ["MOT-025"]},
        },
        headers=headers,
    )
    assert done_res.status_code == 200, done_res.text

    dash = client.get("/api/v1/vehicle-service/component-replacements", headers=headers)
    assert dash.status_code == 200, dash.text
    body = dash.json()
    wo_row = next((w for w in body["work_orders"] if w["work_order_no"] == "WO-REPL-001"), None)
    assert wo_row is not None
    assert wo_row["vehicle_number"] == "TN66REP001"
    assert wo_row["components_changed_count"] == 2
    by_name = {it["component_name"]: it for it in wo_row["items"]}
    assert by_name["Drive Motor"]["old_serial_number"] == "MOT-001"
    assert by_name["Drive Motor"]["new_serial_number"] == "MOT-025"
    assert by_name["Wiring Kit"]["old_serial_number"] == "N/A"
    assert by_name["Wiring Kit"]["new_serial_number"] == "N/A"
    assert by_name["Wiring Kit"]["quantity"] == 2.0

    filtered = client.get(
        f"/api/v1/vehicle-service/component-replacements?item_id={serial_item.id}",
        headers=headers,
    )
    assert filtered.status_code == 200, filtered.text
    assert len(filtered.json()["flat_items"]) == 1
    assert filtered.json()["flat_items"][0]["new_serial_number"] == "MOT-025"

    searched = client.get(
        "/api/v1/vehicle-service/component-replacements?search=MOT-001",
        headers=headers,
    )
    assert searched.status_code == 200, searched.text
    assert len(searched.json()["flat_items"]) == 1
