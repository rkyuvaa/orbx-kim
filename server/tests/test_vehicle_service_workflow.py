import uuid

from app.api.v1 import vehicle_service
from app.models import CrmDropdownOption, UserRole
from app.models.vehicle_service import VSComplaint, VSVehicle
from tests.conftest import auth_headers, login, make_user


def test_create_work_order_with_or_without_assigned_technician(client, db):
    user = make_user("service-create@kim.com", UserRole.ADMIN)
    vehicle = VSVehicle(
        vehicle_number="CREATE-001",
        owner_name="Test Owner",
        owner_phone="1234567890",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([
        user,
        vehicle,
        CrmDropdownOption(
            category="source",
            label="Walk-in",
            value="walk_in",
            order_index=1,
            is_active=True,
        ),
    ])
    db.commit()
    headers = auth_headers(login(client, email=user.email))
    url = "/api/v1/vehicle-service/complaints"
    payload = {
        "vehicle_id": vehicle.id,
        "reported_by": "Test Owner",
        "reported_phone": "1234567890",
        "source": "walk_in",
        "description": "New work order",
    }

    unassigned = client.post(url, json=payload, headers=headers)
    assert unassigned.status_code == 201, unassigned.text
    assert unassigned.json()["status"] == "OPEN"
    assert unassigned.json()["assigned_to_id"] is None
    assert unassigned.json()["source"] == "walk_in"

    assigned = client.post(
        url,
        json={**payload, "assigned_to_id": user.id},
        headers=headers,
    )
    assert assigned.status_code == 201, assigned.text
    assert assigned.json()["status"] == "ASSIGNED"
    assert assigned.json()["assigned_to_id"] == user.id


def test_workflow_updates_and_attachments_persist(client, db, monkeypatch, tmp_path):
    user = make_user("service-admin@kim.com", UserRole.ADMIN)
    vehicle = VSVehicle(
        vehicle_number="TEST-001",
        owner_name="Test Owner",
        owner_phone="1234567890",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([user, vehicle])
    db.flush()
    complaint = VSComplaint(
        complaint_no="VS-TEST-001",
        vehicle_id=vehicle.id,
        reported_by="Test Owner",
        reported_phone="1234567890",
        description="Service workflow test",
    )
    db.add(complaint)
    db.commit()
    complaint_id = complaint.id
    upload_root = tmp_path / "vehicle_service"
    monkeypatch.setattr(vehicle_service, "VS_UPLOADS_DIR", upload_root)
    headers = auth_headers(login(client, email=user.email))
    assigned = client.patch(
        f"/api/v1/vehicle-service/complaints/{complaint_id}",
        json={"assigned_to_id": user.id},
        headers=headers,
    )
    assert assigned.status_code == 200, assigned.text
    assert assigned.json()["status"] == "ASSIGNED"

    document_uploads = (
        ("initial-checklist", "initial.pdf"),
        ("master-checklist", "master.pdf"),
        ("complaints-8d", "report.pdf"),
    )
    for endpoint, filename in document_uploads:
        response = client.post(
            f"/api/v1/vehicle-service/complaints/{complaint_id}/{endpoint}",
            files={"file": (filename, b"test document", "application/pdf")},
            headers=headers,
        )
        assert response.status_code == 200, response.text
        url = response.json()["url"]
        assert url.startswith("/uploads/vehicle_service/")
        assert (upload_root / url.removeprefix("/uploads/vehicle_service/")).is_file()
        workflow_response = client.patch(
            f"/api/v1/vehicle-service/complaints/{complaint_id}",
            json={"technician_remarks": "Updated after upload"},
            headers=headers,
        )
        assert workflow_response.status_code == 200, workflow_response.text
        workflow_data = workflow_response.json()
        assert workflow_data[
            {
                "initial-checklist": "initial_checklist_url",
                "master-checklist": "master_checklist_url",
                "complaints-8d": "complaints_8d_url",
            }[endpoint]
        ] == url

    images_response = client.post(
        f"/api/v1/vehicle-service/complaints/{complaint_id}/vehicle-images",
        files=[("files", ("vehicle.png", b"test image", "image/png"))],
        headers=headers,
    )
    assert images_response.status_code == 200, images_response.text
    image_url = images_response.json()["urls"][0]
    assert (upload_root / image_url.removeprefix("/uploads/vehicle_service/")).is_file()
    image_update_response = client.patch(
        f"/api/v1/vehicle-service/complaints/{complaint_id}",
        json={"service_type": "PAID"},
        headers=headers,
    )
    assert image_update_response.status_code == 200, image_update_response.text
    assert image_update_response.json()["vehicle_images"] == f'["{image_url}"]'

    workflow_response = client.patch(
        f"/api/v1/vehicle-service/complaints/{complaint_id}",
        json={
            "est_delivery_date": "2026-11-02",
            "can_data_collected": False,
            "technician_remarks": "Inspected",
            "odometer_reading": 123.5,
            "timer_started_at": "2026-11-01T10:00:00Z",
            "service_hours": 1.25,
            "service_type": "PAID",
        },
        headers=headers,
    )
    assert workflow_response.status_code == 200, workflow_response.text
    assert workflow_response.json()["can_data_collected"] is False

    db.expire_all()
    saved = db.get(VSComplaint, complaint_id)
    assert saved is not None
    assert saved.initial_checklist_url is not None
    assert saved.master_checklist_url is not None
    assert saved.complaints_8d_url is not None
    assert saved.vehicle_images == f'["{image_url}"]'
    assert saved.est_delivery_date.isoformat() == "2026-11-02"
    assert saved.can_data_collected is False
    assert saved.technician_remarks == "Inspected"
    assert saved.odometer_reading == 123.5
    assert saved.service_hours == 1.25
    assert saved.service_type.value == "PAID"


def test_work_order_status_lifecycle_and_unassigned_edit_guard(client, db):
    user = make_user("service-status-undo@kim.com", UserRole.ADMIN)
    vehicle = VSVehicle(
        vehicle_number="UNDO-001",
        owner_name="Test Owner",
        owner_phone="1234567890",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([user, vehicle])
    db.flush()
    complaint = VSComplaint(
        complaint_no="VS-UNDO-001",
        vehicle_id=vehicle.id,
        reported_by="Test Owner",
        reported_phone="1234567890",
        description="Status undo test",
    )
    db.add(complaint)
    db.commit()
    headers = auth_headers(login(client, email=user.email))
    complaint_url = f"/api/v1/vehicle-service/complaints/{complaint.id}"

    blocked_update = client.patch(
        complaint_url,
        json={"technician_remarks": "Must remain blocked"},
        headers=headers,
    )
    assert blocked_update.status_code == 409
    blocked_note = client.post(
        f"{complaint_url}/notes",
        json={"note": "Must remain blocked"},
        headers=headers,
    )
    assert blocked_note.status_code == 409
    blocked_upload = client.post(
        f"{complaint_url}/initial-checklist",
        files={"file": ("initial.pdf", b"test document", "application/pdf")},
        headers=headers,
    )
    assert blocked_upload.status_code == 409

    acknowledged = client.patch(complaint_url, json={"status": "ACKNOWLEDGED"}, headers=headers)
    assert acknowledged.status_code == 200, acknowledged.text
    assert acknowledged.json()["status"] == "ACKNOWLEDGED"

    assigned = client.patch(
        complaint_url,
        json={"assigned_to_id": user.id},
        headers=headers,
    )
    assert assigned.status_code == 200, assigned.text
    assert assigned.json()["status"] == "ASSIGNED"

    blocked_start = client.patch(complaint_url, json={"status": "IN_PROGRESS"}, headers=headers)
    assert blocked_start.status_code == 409

    blocked_start_no_jobwork = client.patch(
        complaint_url,
        json={"status": "IN_PROGRESS", "timer_started_at": "2026-11-01T10:00:00Z"},
        headers=headers,
    )
    assert blocked_start_no_jobwork.status_code == 409
    assert blocked_start_no_jobwork.json()["detail"] == "Assign job work to a user before starting service"

    jobwork_assigned = client.patch(
        complaint_url,
        json={"job_work_assigned_to_id": user.id},
        headers=headers,
    )
    assert jobwork_assigned.status_code == 200, jobwork_assigned.text
    assert jobwork_assigned.json()["job_work_assigned_to_id"] == user.id

    blocked_start_no_odometer = client.patch(
        complaint_url,
        json={"status": "IN_PROGRESS", "timer_started_at": "2026-11-01T10:00:00Z"},
        headers=headers,
    )
    assert blocked_start_no_odometer.status_code == 409
    assert blocked_start_no_odometer.json()["detail"] == "Fill the mandatory field: Odometer (km)"

    workflow_fields = client.patch(
        complaint_url,
        json={"odometer_reading": 12345, "est_delivery_date": "2026-11-05"},
        headers=headers,
    )
    assert workflow_fields.status_code == 200, workflow_fields.text

    blocked_start_no_voices = client.patch(
        complaint_url,
        json={"status": "IN_PROGRESS", "timer_started_at": "2026-11-01T10:00:00Z"},
        headers=headers,
    )
    assert blocked_start_no_voices.status_code == 409
    assert blocked_start_no_voices.json()["detail"] == "Fill the mandatory field: Customer Voice and Technician Voice"

    advice = client.post(
        f"{complaint_url}/technician-advice",
        json={"customer_voice": "Customer reports noise", "technician_voice": "Confirmed bearing wear"},
        headers=headers,
    )
    assert advice.status_code == 201, advice.text

    started = client.patch(
        complaint_url,
        json={"status": "IN_PROGRESS", "timer_started_at": "2026-11-01T10:00:00Z"},
        headers=headers,
    )
    assert started.status_code == 200, started.text
    assert started.json()["status"] == "IN_PROGRESS"

    resolved = client.patch(
        complaint_url,
        json={"status": "RESOLVED", "timer_ended_at": "2026-11-01T11:00:00Z"},
        headers=headers,
    )
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["status"] == "RESOLVED"
    assert resolved.json()["resolved_at"] is not None

    reverted = client.patch(complaint_url, json={"status": "IN_PROGRESS"}, headers=headers)
    assert reverted.status_code == 409
    still_resolved = client.get(complaint_url, headers=headers)
    assert still_resolved.json()["status"] == "RESOLVED"
    assert still_resolved.json()["resolved_at"] is not None

    db.expire_all()
    saved = db.get(VSComplaint, complaint.id)
    assert saved is not None
    assert saved.status == "RESOLVED"
    assert saved.resolved_at is not None


def test_complaint_reporter_source_jobwork_category_description_roundtrip(client, db):
    user = make_user("service-fields@kim.com", UserRole.ADMIN)
    other = make_user("service-jobwork@kim.com", UserRole.ADMIN)
    vehicle = VSVehicle(
        vehicle_number="FIELDS-001",
        owner_name="Fields Owner",
        owner_phone="9876543210",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([
        user,
        other,
        vehicle,
        CrmDropdownOption(
            category="source",
            label="Walk-in",
            value="walk_in",
            order_index=1,
            is_active=True,
        ),
    ])
    db.commit()
    headers = auth_headers(login(client, email=user.email))
    url = "/api/v1/vehicle-service/complaints"

    created = client.post(
        url,
        json={
            "vehicle_id": vehicle.id,
            "reported_by": "Fields Owner",
            "reported_phone": "9876543210",
            "reporter_address": "12 Test Street, Chennai",
            "source": "walk_in",
            "category": "BREAKDOWN",
            "description": "Engine noise",
            "assigned_to_id": user.id,
            "job_work_assigned_to_id": other.id,
        },
        headers=headers,
    )
    assert created.status_code == 201, created.text
    body = created.json()
    complaint_id = body["id"]
    assert body["reporter_address"] == "12 Test Street, Chennai"
    assert body["source"] == "walk_in"
    assert body["job_work_assigned_to_id"] == other.id
    assert body["job_work_assigned_to_name"] == other.full_name
    assert body["category"] == "BREAKDOWN"
    assert body["description"] == "Engine noise"

    fetched = client.get(f"{url}/{complaint_id}", headers=headers)
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["reporter_address"] == "12 Test Street, Chennai"
    assert fetched.json()["job_work_assigned_to_id"] == other.id

    updated = client.patch(
        f"{url}/{complaint_id}",
        json={
            "source": "walk_in",
            "job_work_assigned_to_id": user.id,
            "category": "GENERAL",
            "description": "Updated description",
        },
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["job_work_assigned_to_id"] == user.id
    assert updated.json()["category"] == "GENERAL"
    assert updated.json()["description"] == "Updated description"

    db.expire_all()
    saved = db.get(VSComplaint, complaint_id)
    assert saved.job_work_assigned_to_id == user.id
    assert saved.category == "GENERAL"
    assert saved.description == "Updated description"


def test_admin_reopen_resolved_work_order_one_time(client, db):
    admin = make_user("reopen-admin@kim.com", UserRole.ADMIN)
    viewer = make_user("reopen-viewer@kim.com", UserRole.SALES_EXECUTIVE)
    vehicle = VSVehicle(
        vehicle_number="REOPEN-001",
        owner_name="Test Owner",
        owner_phone="1234567890",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([admin, viewer, vehicle])
    db.flush()
    complaint = VSComplaint(
        complaint_no="VS-REOPEN-001",
        vehicle_id=vehicle.id,
        reported_by="Test Owner",
        reported_phone="1234567890",
        description="Legacy resolved work order without mandatory fields",
        status="RESOLVED",
        assigned_to_id=admin.id,
        job_work_assigned_to_id=admin.id,
    )
    db.add(complaint)
    db.commit()
    complaint_url = f"/api/v1/vehicle-service/complaints/{complaint.id}"

    viewer_headers = auth_headers(login(client, email=viewer.email))
    admin_headers = auth_headers(login(client, email=admin.email))

    forbidden_reopen = client.patch(
        complaint_url,
        json={"status": "IN_PROGRESS", "reopen": True, "timer_started_at": "2026-11-02T10:00:00Z"},
        headers=viewer_headers,
    )
    assert forbidden_reopen.status_code == 403

    blocked_plain = client.patch(
        complaint_url,
        json={"status": "IN_PROGRESS", "timer_started_at": "2026-11-02T10:00:00Z"},
        headers=viewer_headers,
    )
    assert blocked_plain.status_code == 409

    reopened = client.patch(
        complaint_url,
        json={
            "status": "IN_PROGRESS",
            "reopen": True,
            "timer_started_at": "2026-11-02T10:00:00Z",
            "timer_ended_at": None,
        },
        headers=admin_headers,
    )
    assert reopened.status_code == 200, reopened.text
    assert reopened.json()["status"] == "IN_PROGRESS"
    assert reopened.json()["timer_started_at"] is not None
    assert reopened.json()["timer_ended_at"] is None

    reopened_again = client.patch(
        complaint_url,
        json={"status": "IN_PROGRESS", "reopen": True, "timer_started_at": "2026-11-02T11:00:00Z"},
        headers=admin_headers,
    )
    assert reopened_again.status_code == 409

    resolved_again = client.patch(
        complaint_url,
        json={"status": "RESOLVED", "timer_ended_at": "2026-11-02T12:00:00Z"},
        headers=admin_headers,
    )
    assert resolved_again.status_code == 200, resolved_again.text
    assert resolved_again.json()["status"] == "RESOLVED"


def _invoice_gating_setup(db, email):
    user = make_user(email, UserRole.ADMIN)
    vehicle = VSVehicle(
        vehicle_number=f"INV-{email.split('@')[0].upper()}-001",
        owner_name="Test Owner",
        owner_phone="1234567890",
        qr_token=uuid.uuid4().hex,
    )
    db.add_all([user, vehicle])
    db.flush()
    complaint = VSComplaint(
        complaint_no=f"VS-{email.split('@')[0].upper()}-001",
        vehicle_id=vehicle.id,
        reported_by="Test Owner",
        reported_phone="1234567890",
        description="Invoice gating test",
        status="IN_PROGRESS",
        assigned_to_id=user.id,
        job_work_assigned_to_id=user.id,
    )
    db.add(complaint)
    db.commit()
    return user, complaint


def test_resolve_without_costs_generates_no_invoice(client, db):
    user, complaint = _invoice_gating_setup(db, "inv-nocost@kim.com")
    headers = auth_headers(login(client, email=user.email))
    complaint_url = f"/api/v1/vehicle-service/complaints/{complaint.id}"

    resolved = client.patch(
        complaint_url,
        json={"status": "RESOLVED", "timer_ended_at": "2026-11-01T11:00:00Z"},
        headers=headers,
    )
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["status"] == "RESOLVED"
    assert resolved.json()["invoice_no"] is None

    generated = client.post(f"{complaint_url}/generate-invoice", headers=headers)
    assert generated.status_code == 409
    assert generated.json()["detail"] == "Add at least one spare/service line before generating the invoice"


def test_resolve_with_costs_generates_invoice(client, db):
    user, complaint = _invoice_gating_setup(db, "inv-withcost@kim.com")
    headers = auth_headers(login(client, email=user.email))
    complaint_url = f"/api/v1/vehicle-service/complaints/{complaint.id}"

    added = client.post(
        f"{complaint_url}/costs",
        json={"item_name": "Brake pad", "quantity": 2, "unit_price": 500, "tax_pct": 18},
        headers=headers,
    )
    assert added.status_code == 201, added.text
    assert added.json()["total_price"] == 1180.0

    resolved = client.patch(
        complaint_url,
        json={"status": "RESOLVED", "timer_ended_at": "2026-11-01T11:00:00Z"},
        headers=headers,
    )
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["invoice_no"] is not None
    assert resolved.json()["invoice_no"].startswith("SER-BLR-")


def test_cost_added_after_resolve_generates_invoice(client, db):
    user, complaint = _invoice_gating_setup(db, "inv-latecost@kim.com")
    headers = auth_headers(login(client, email=user.email))
    complaint_url = f"/api/v1/vehicle-service/complaints/{complaint.id}"

    resolved = client.patch(
        complaint_url,
        json={"status": "RESOLVED", "timer_ended_at": "2026-11-01T11:00:00Z"},
        headers=headers,
    )
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["invoice_no"] is None

    added = client.post(
        f"{complaint_url}/costs",
        json={"item_name": "Oil filter", "quantity": 1, "unit_price": 300, "tax_pct": 0},
        headers=headers,
    )
    assert added.status_code == 201, added.text

    fetched = client.get(complaint_url, headers=headers)
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["invoice_no"] is not None
    assert fetched.json()["invoice_no"].startswith("SER-BLR-")

    generated = client.post(f"{complaint_url}/generate-invoice", headers=headers)
    assert generated.status_code == 200, generated.text
    assert generated.json()["invoice_no"] == fetched.json()["invoice_no"]


def test_cost_endpoints_blocked_on_closed_work_order(client, db):
    user, complaint = _invoice_gating_setup(db, "inv-closed@kim.com")
    headers = auth_headers(login(client, email=user.email))
    complaint_url = f"/api/v1/vehicle-service/complaints/{complaint.id}"

    added = client.post(
        f"{complaint_url}/costs",
        json={"item_name": "Spark plug", "quantity": 4, "unit_price": 150, "tax_pct": 18},
        headers=headers,
    )
    assert added.status_code == 201, added.text
    cost_id = added.json()["id"]

    resolved = client.patch(
        complaint_url,
        json={"status": "RESOLVED", "timer_ended_at": "2026-11-01T11:00:00Z"},
        headers=headers,
    )
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["invoice_no"] is not None

    closed = client.post(
        f"{complaint_url}/close",
        json={"bypass_otp": True, "bypass_reason": "test"},
        headers=headers,
    )
    assert closed.status_code == 200, closed.text
    assert closed.json()["status"] == "CLOSED"

    add_blocked = client.post(
        f"{complaint_url}/costs",
        json={"item_name": "Wiper", "quantity": 1, "unit_price": 200, "tax_pct": 0},
        headers=headers,
    )
    assert add_blocked.status_code == 409
    assert "closed work order" in add_blocked.json()["detail"]

    update_blocked = client.patch(
        f"{complaint_url}/costs/{cost_id}",
        json={"quantity": 2},
        headers=headers,
    )
    assert update_blocked.status_code == 409

    delete_blocked = client.delete(f"{complaint_url}/costs/{cost_id}", headers=headers)
    assert delete_blocked.status_code == 409


def test_delete_last_cost_keeps_issued_invoice_no(client, db):
    user, complaint = _invoice_gating_setup(db, "inv-lastdel@kim.com")
    headers = auth_headers(login(client, email=user.email))
    complaint_url = f"/api/v1/vehicle-service/complaints/{complaint.id}"

    added = client.post(
        f"{complaint_url}/costs",
        json={"item_name": "Brake shoe", "quantity": 1, "unit_price": 800, "tax_pct": 0},
        headers=headers,
    )
    assert added.status_code == 201, added.text
    cost_id = added.json()["id"]

    resolved = client.patch(
        complaint_url,
        json={"status": "RESOLVED", "timer_ended_at": "2026-11-01T11:00:00Z"},
        headers=headers,
    )
    assert resolved.status_code == 200, resolved.text
    invoice_no = resolved.json()["invoice_no"]
    assert invoice_no is not None

    deleted = client.delete(f"{complaint_url}/costs/{cost_id}", headers=headers)
    assert deleted.status_code == 204, deleted.text

    fetched = client.get(complaint_url, headers=headers)
    assert fetched.json()["invoice_no"] == invoice_no
    assert fetched.json()["costs"] == []
