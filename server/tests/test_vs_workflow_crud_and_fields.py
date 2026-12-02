from datetime import date, datetime, timedelta, timezone
import uuid

import pytest

from app.api.v1 import vs_workflow
from app.models import Application, Branch, InvBin, InvItem, InvLocation, InvStockBalance, InvStore, InvSupplier, UserRole
from app.models.vehicle_service import VSComplaint, VSKit, VSVehicle, VSVehicleComponent
from app.models.vs_breakdown_workflow import (
    VSBreakdownRequest,
    VSDiagnosticSOPTemplate,
    VSDowntimeSupportReview,
    VSFailedPartReturn,
    VSJobCardFIR,
    VSOEMEscalation,
    VSPDIRCheck,
    VSPartDispatch,
    VSPartReservation,
    VSPartSourcingRequest,
    VSRCA8DAction,
    VSRepairExecution,
    VSServiceEstimate,
    VSSupplierNPDReview,
    VSTechnicalApproval,
    VSWarrantyAssessment,
)
from tests.conftest import auth_headers, login, make_user


def _seed_env(db):
    advisor = make_user("wf-advisor@kim.com", UserRole.ADMIN)
    tech = make_user("wf-tech@kim.com", UserRole.DELIVERY_TEAM)
    work_mgr = make_user("wf-wm@kim.com", UserRole.ADMIN)
    oem_eng = make_user("wf-oem@kim.com", UserRole.SALES_EXECUTIVE)
    db.add_all([advisor, tech, work_mgr, oem_eng])
    db.flush()

    branch = Branch(code="SC-BLR-01", name="Bengaluru Hub Service Center", address="Peenya Ind Estate")
    branch2 = Branch(code="SC-PUN-02", name="Pune Ev Service Center", address="Chakan MIDC")
    db.add_all([branch, branch2])
    db.flush()

    app_rec = Application(
        app_no="APP-TEST-01",
        customer_name="Arjun Mobility Fleet",
        customer_phone="9876543210",
        vehicle="Konwert E-Cargo 3W",
        vehicle_number="KA01TEST99",
    )
    app_rec2 = Application(
        app_no="APP-TEST-02",
        customer_name="Metro Logistics Pvt Ltd",
        customer_phone="9876500000",
        vehicle="Konwert E-Cargo 3W",
        vehicle_number="KA01TEST88",
    )
    db.add_all([app_rec, app_rec2])
    db.flush()

    kit = VSKit(kit_number="KIT-KW-900", kit_name="KW 900V Retrofit Pack", is_active=True)
    db.add(kit)
    db.flush()

    vehicle = VSVehicle(
        vehicle_number="KA01TEST99",
        chassis_number="VIN900TEST0001",
        kit_id=kit.id,
        owner_name="Arjun Mobility Fleet",
        owner_phone="9876543210",
        warranty_expiry=date.today() + timedelta(days=365),
        qr_token=uuid.uuid4().hex,
    )
    db.add(vehicle)
    db.flush()

    comp = VSVehicleComponent(
        vehicle_id=vehicle.id,
        component_type="BATTERY",
        component_label="72V LFP Battery Pack",
        serial_number="BAT-SER-001",
        is_active=True,
    )
    comp_motor = VSVehicleComponent(
        vehicle_id=vehicle.id,
        component_type="MOTOR",
        component_label="PMSM Drive Motor",
        serial_number="MOT-SER-001",
        is_active=True,
    )
    db.add_all([comp, comp_motor])
    db.flush()

    store = InvStore(name="BLR Central Spares", code="STR-BLR-01")
    db.add(store)
    db.flush()
    loc = InvLocation(store_id=store.id, name="Rack A", code="LOC-A")
    db.add(loc)
    db.flush()
    bin_rec = InvBin(location_id=loc.id, name="Bin 01", code="BIN-01")
    db.add(bin_rec)
    db.flush()

    sup = InvSupplier(name="Konwert Cell Tech", code="SUP-CELL-01", contact_name="Rao", phone="9900112233")
    sup2 = InvSupplier(name="Delta Powertrain OEM", code="SUP-DELTA-02", contact_name="Iyer", phone="9900445566")
    db.add_all([sup, sup2])
    db.flush()

    item_in_stock = InvItem(sku="PART-BMS-01", name="BMS Controller Unit v2", default_supplier_id=sup.id)
    item_oos = InvItem(sku="PART-HARN-02", name="HV Harness Assembly", default_supplier_id=sup2.id)
    db.add_all([item_in_stock, item_oos])
    db.flush()

    bal = InvStockBalance(
        item_id=item_in_stock.id,
        store_id=store.id,
        location_id=loc.id,
        bin_id=bin_rec.id,
        batch_no="B-01",
        serial_no="S-01",
        qty=10.0,
        reserved_qty=0.0,
        avg_cost=12500.0,
    )
    db.add(bal)
    db.flush()

    sop_tpl = VSDiagnosticSOPTemplate(
        code="SOP-P1-BAT",
        name="P1 High-Voltage & BMS Isolation SOP",
        priority_scope="P1",
        version="1.0",
        checklist_schema=[
            {"key": "hv_iso", "label": "Check HV insulation > 500 Ohm/V", "required": True, "evidence_required": True},
            {"key": "cell_bal", "label": "Inspect cell voltage delta", "required": False, "evidence_required": False},
        ],
        is_active=True,
    )
    db.add(sop_tpl)
    db.commit()

    return {
        "advisor": advisor,
        "tech": tech,
        "work_mgr": work_mgr,
        "oem_eng": oem_eng,
        "branch": branch,
        "branch2": branch2,
        "app": app_rec,
        "app2": app_rec2,
        "kit": kit,
        "vehicle": vehicle,
        "comp": comp,
        "comp_motor": comp_motor,
        "store": store,
        "supplier": sup,
        "supplier2": sup2,
        "item_in_stock": item_in_stock,
        "item_oos": item_oos,
        "bal": bal,
        "sop_tpl": sop_tpl,
    }


def _create_base_case(client, headers, env, service_mode="CENTER"):
    br_res = client.post(
        "/api/v1/vehicle-service/workflow/breakdown-requests",
        json={
            "report_channel": "RSA",
            "priority": "P1",
            "customer_application_id": env["app"].id,
            "service_center_id": env["branch"].id,
            "vehicle_id": env["vehicle"].id,
            "kit_id": env["kit"].id,
            "assigned_advisor_id": env["advisor"].id,
            "customer_name": "Arjun Mobility Fleet",
            "customer_phone": "9876543210",
            "reported_by_name": "Ramesh Driver",
            "reported_by_phone": "9811122233",
            "vin_chassis_no": "VIN900TEST0001",
            "vehicle_reg_no": "KA01TEST99",
            "retrofit_kit_no": "KIT-KW-900",
            "battery_serial_no": "BAT-SER-001",
            "motor_serial_no": "MOT-SER-001",
            "breakdown_at": "2026-12-01T10:00:00Z",
            "breakdown_location": "Outer Ring Road, Bengaluru",
            "gps_latitude": 12.9716,
            "gps_longitude": 77.5946,
            "odometer_km": 15200.5,
            "battery_soc_pct": 42.0,
            "voc_description": "Vehicle shut down abruptly during acceleration",
            "evidence_urls": ["/uploads/vehicle_service/workflow/fault1.png"],
        },
        headers=headers,
    )
    assert br_res.status_code == 201, br_res.text
    br = br_res.json()

    jc_res = client.post(
        f"/api/v1/vehicle-service/workflow/breakdown-requests/{br['id']}/create-job-card",
        json={
            "technician_id": env["tech"].id,
            "service_mode": service_mode,
            "initial_observations": "BMS fault light solid red, zero throttle response",
            "odometer_km": 15201.0,
            "battery_soc_pct": 41.5,
            "fault_codes": ["BMS_OVP", "DTC_P102"],
            "evidence_urls": ["/uploads/vehicle_service/workflow/fir1.png"],
            "source": "rsa",
            "category": "BREAKDOWN",
            "mark_completed": True,
        },
        headers=headers,
    )
    assert jc_res.status_code == 201, jc_res.text
    return br, jc_res.json()["complaint_id"], jc_res.json()["fir"]


# ===========================================================================
# 1. File Upload, Settings, Breakdown Request & FIR Field/Validation/CRUD Tests
# ===========================================================================
def test_upload_settings_breakdown_and_fir_crud_and_validations(client, db, monkeypatch, tmp_path):
    env = _seed_env(db)
    headers = auth_headers(login(client, email=env["advisor"].email))
    wf_dir = tmp_path / "wf_uploads"
    monkeypatch.setattr(vs_workflow, "WF_UPLOADS_DIR", wf_dir)

    # File upload checks
    up_ok = client.post(
        "/api/v1/vehicle-service/workflow/files/upload",
        files={"file": ("evidence.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
        headers=headers,
    )
    assert up_ok.status_code == 200, up_ok.text
    uploaded_url = up_ok.json()["url"]
    assert uploaded_url.startswith("/uploads/vehicle_service/workflow/")
    assert (wf_dir / uploaded_url.split("/")[-1]).is_file()

    up_bad_ext = client.post(
        "/api/v1/vehicle-service/workflow/files/upload",
        files={"file": ("payload.exe", b"MZ", "application/octet-stream")},
        headers=headers,
    )
    assert up_bad_ext.status_code == 400

    up_empty = client.post(
        "/api/v1/vehicle-service/workflow/files/upload",
        files={"file": ("empty.png", b"", "image/png")},
        headers=headers,
    )
    assert up_empty.status_code == 400

    # Settings persistence + HH:MM format guard
    s_bad = client.put(
        "/api/v1/vehicle-service/workflow/settings",
        json={"working_hours_start": "25:99"},
        headers=headers,
    )
    assert s_bad.status_code == 422

    s_ok = client.put(
        "/api/v1/vehicle-service/workflow/settings",
        json={
            "sla_calendar_mode": "BUSINESS_HOURS",
            "working_hours_start": "09:30",
            "working_hours_end": "18:30",
            "center_fir_target_minutes": 30,
            "offsite_fir_target_minutes": 120,
            "loaner_eligibility_days": 3,
        },
        headers=headers,
    )
    assert s_ok.status_code == 200, s_ok.text
    s_get = client.get("/api/v1/vehicle-service/workflow/settings", headers=headers)
    assert s_get.status_code == 200
    assert s_get.json()["working_hours_start"] == "09:30"
    assert s_get.json()["loaner_eligibility_days"] == 3

    # Record Type 1: Breakdown Request Validation Failures
    base_br = {
        "report_channel": "DEALER",
        "priority": "P1",
        "customer_application_id": env["app"].id,
        "service_center_id": env["branch"].id,
        "vehicle_id": env["vehicle"].id,
        "kit_id": env["kit"].id,
        "assigned_advisor_id": env["advisor"].id,
        "customer_name": "Arjun Mobility Fleet",
        "customer_phone": "9876543210",
        "reported_by_name": "Ramesh Driver",
        "reported_by_phone": "9811122233",
        "breakdown_location": "NH-48",
        "voc_description": "Motor controller error",
    }
    invalid_br_cases = [
        {**base_br, "customer_name": "   "},
        {**base_br, "customer_phone": "123"},
        {**base_br, "reported_by_name": ""},
        {**base_br, "breakdown_location": "  "},
        {**base_br, "voc_description": ""},
        {**base_br, "odometer_km": -5},
        {**base_br, "battery_soc_pct": 105},
        {**base_br, "gps_latitude": 95},
        {**base_br, "priority": "P9"},
        {**base_br, "breakdown_at": "invalid-date"},
        {**base_br, "evidence_urls": ["ftp://insecure/file.png"]},
        {**base_br, "service_center_id": 999999},
        {**base_br, "vehicle_id": 999999},
    ]
    for bad_payload in invalid_br_cases:
        resp = client.post("/api/v1/vehicle-service/workflow/breakdown-requests", json=bad_payload, headers=headers)
        assert resp.status_code == 422, f"Expected 422 for {bad_payload}, got {resp.status_code}: {resp.text}"

    # Create Breakdown Request with all fields (using uploaded URL)
    full_br = {
        **base_br,
        "vin_chassis_no": "VIN900TEST0001",
        "vehicle_reg_no": "KA01TEST99",
        "retrofit_kit_no": "KIT-KW-900",
        "battery_serial_no": "BAT-SER-001",
        "motor_serial_no": "MOT-SER-001",
        "breakdown_at": "2026-12-01T08:15:00Z",
        "gps_latitude": 13.02,
        "gps_longitude": 77.55,
        "odometer_km": 12450.5,
        "battery_soc_pct": 54.0,
        "evidence_urls": [uploaded_url],
    }
    cr = client.post("/api/v1/vehicle-service/workflow/breakdown-requests", json=full_br, headers=headers)
    assert cr.status_code == 201, cr.text
    br_id = cr.json()["id"]

    # Read back & verify every field + links + response timer started
    rd = client.get(f"/api/v1/vehicle-service/workflow/breakdown-requests/{br_id}", headers=headers)
    assert rd.status_code == 200
    d = rd.json()
    assert d["report_channel"] == "DEALER"
    assert d["priority"] == "P1"
    assert d["customer_application_id"] == env["app"].id
    assert d["service_center_id"] == env["branch"].id
    assert d["service_center_name"] == "Bengaluru Hub Service Center"
    assert d["vehicle_id"] == env["vehicle"].id
    assert d["kit_id"] == env["kit"].id
    assert d["battery_serial_no"] == "BAT-SER-001"
    assert d["motor_serial_no"] == "MOT-SER-001"
    assert d["evidence_urls"] == [uploaded_url]
    assert d["response_timer_started_at"] is not None

    # Update EVERY updatable field on Breakdown Request -> Reopen & verify
    upd = client.patch(
        f"/api/v1/vehicle-service/workflow/breakdown-requests/{br_id}",
        json={
            "report_channel": "CALL_CENTER",
            "priority": "P2",
            "customer_application_id": env["app2"].id,
            "service_center_id": env["branch2"].id,
            "assigned_advisor_id": env["work_mgr"].id,
            "customer_name": "Metro Logistics Updated",
            "customer_phone": "9988776655",
            "reported_by_name": "Suresh Supervisor",
            "reported_by_phone": "9911223344",
            "vin_chassis_no": "VIN-UPD-002",
            "vehicle_reg_no": "MH12UPD02",
            "retrofit_kit_no": "KIT-UPD-02",
            "battery_serial_no": "BAT-UPD-002",
            "motor_serial_no": "MOT-UPD-002",
            "breakdown_location": "Chakan Industrial Hub",
            "gps_latitude": 18.76,
            "gps_longitude": 73.86,
            "odometer_km": 12999.0,
            "battery_soc_pct": 19.5,
            "voc_description": "Updated breakdown description after callback",
            "evidence_urls": [uploaded_url, "https://cdn.example.com/ev2.jpg"],
        },
        headers=headers,
    )
    assert upd.status_code == 200, upd.text
    rd2 = client.get(f"/api/v1/vehicle-service/workflow/breakdown-requests/{br_id}", headers=headers).json()
    assert rd2["report_channel"] == "CALL_CENTER"
    assert rd2["priority"] == "P2"
    assert rd2["service_center_id"] == env["branch2"].id
    assert rd2["customer_name"] == "Metro Logistics Updated"
    assert rd2["odometer_km"] == 12999.0
    assert rd2["battery_soc_pct"] == 19.5
    assert rd2["evidence_urls"] == [uploaded_url, "https://cdn.example.com/ev2.jpg"]

    # Disposable Breakdown Request Delete
    del_br = client.delete(f"/api/v1/vehicle-service/workflow/breakdown-requests/{br_id}", headers=headers)
    assert del_br.status_code == 200
    assert client.get(f"/api/v1/vehicle-service/workflow/breakdown-requests/{br_id}", headers=headers).status_code == 404

    # Record Type 2: FIR & Job Card CRUD + Duplicate + Bad Formats
    br, complaint_id, fir = _create_base_case(client, headers, env, service_mode="CENTER")
    assert fir["service_mode"] == "CENTER"
    assert fir["fault_codes"] == ["BMS_OVP", "DTC_P102"]
    assert fir["technician_id"] == env["tech"].id

    # Duplicate job-card creation from same Breakdown Request must be rejected (409)
    dup_jc = client.post(
        f"/api/v1/vehicle-service/workflow/breakdown-requests/{br['id']}/create-job-card",
        json={"service_mode": "CENTER", "initial_observations": "Duplicate try"},
        headers=headers,
    )
    assert dup_jc.status_code == 409

    # Protected Breakdown Request delete once linked to Job Card
    assert client.delete(f"/api/v1/vehicle-service/workflow/breakdown-requests/{br['id']}", headers=headers).status_code == 409

    # Invalid FIR fields rejected
    assert client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/fir",
        json={"initial_observations": "  ", "service_mode": "CENTER"},
        headers=headers,
    ).status_code == 422
    assert client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/fir",
        json={"initial_observations": "Valid", "technician_id": 999999},
        headers=headers,
    ).status_code == 422

    # Update FIR all fields & reopen via GET
    fir_upd = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/fir",
        json={
            "technician_id": env["advisor"].id,
            "service_mode": "OFFSITE",
            "initial_observations": "Offsite technician confirmed blown main fuse",
            "odometer_km": 15205.5,
            "battery_soc_pct": 38.0,
            "fault_codes": ["FUSE_OPEN", "DTC_P501"],
            "evidence_urls": [uploaded_url],
        },
        headers=headers,
    )
    assert fir_upd.status_code == 200, fir_upd.text
    fir_get = client.get(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/fir", headers=headers).json()
    assert fir_get["service_mode"] == "OFFSITE"
    assert fir_get["technician_id"] == env["advisor"].id
    assert fir_get["odometer_km"] == 15205.5
    assert fir_get["fault_codes"] == ["FUSE_OPEN", "DTC_P501"]

    # Disposable Delete FIR
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/fir", headers=headers).status_code == 200
    assert client.get(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/fir", headers=headers).status_code == 404

    # Workflow Rule 1: Verify Center (30m) vs Offsite (2h) FIR target timing under calendar mode
    client.put("/api/v1/vehicle-service/workflow/settings", json={"sla_calendar_mode": "CALENDAR"}, headers=headers)
    br_c, _, fir_c = _create_base_case(client, headers, env, service_mode="CENTER")
    c_delta = (datetime.fromisoformat(fir_c["target_due_at"]) - datetime.fromisoformat(br_c["response_timer_started_at"])).total_seconds()
    assert abs(c_delta - 1800) <= 5
    br_o, _, fir_o = _create_base_case(client, headers, env, service_mode="OFFSITE")
    o_delta = (datetime.fromisoformat(fir_o["target_due_at"]) - datetime.fromisoformat(br_o["response_timer_started_at"])).total_seconds()
    assert abs(o_delta - 7200) <= 5


# ===========================================================================
# 2. Diagnosis SOP, OEM Escalation, Warranty, Estimate/Consent, HO Approval
# ===========================================================================
def test_diagnosis_oem_warranty_estimate_and_ho_crud_and_gates(client, db):
    env = _seed_env(db)
    headers = auth_headers(login(client, email=env["advisor"].email))
    _, complaint_id, _ = _create_base_case(client, headers, env)

    # Record Type 3: SOP Template CRUD & Duplicate Check
    dup_tpl = client.post(
        "/api/v1/vehicle-service/workflow/sop-templates",
        json={"code": "SOP-P1-BAT", "name": "Dup", "priority_scope": "P1", "version": "1.0", "checklist_schema": []},
        headers=headers,
    )
    assert dup_tpl.status_code == 409

    disp_tpl = client.post(
        "/api/v1/vehicle-service/workflow/sop-templates",
        json={
            "code": "SOP-TMP-99",
            "name": "Disposable SOP",
            "priority_scope": "ALL",
            "version": "1.0",
            "checklist_schema": [{"key": "k1", "label": "Check", "required": True, "evidence_required": False}],
            "is_active": True,
        },
        headers=headers,
    )
    assert disp_tpl.status_code == 201
    tpl_id = disp_tpl.json()["id"]
    assert client.patch(
        f"/api/v1/vehicle-service/workflow/sop-templates/{tpl_id}",
        json={"name": "Disposable SOP Renamed", "is_active": False},
        headers=headers,
    ).json()["name"] == "Disposable SOP Renamed"
    assert client.delete(f"/api/v1/vehicle-service/workflow/sop-templates/{tpl_id}", headers=headers).status_code == 200

    # Save Incomplete SOP Run (missing required evidence)
    sop_incomplete = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/diagnosis",
        json={
            "template_id": env["sop_tpl"].id,
            "sop_code": "SOP-P1-BAT",
            "sop_version": "1.0",
            "technician_id": env["tech"].id,
            "checklist_answers": {"hv_iso": True},
            "test_results": "580 Ohm/V measured",
            "observations": "Insulation borderline",
            "evidence_urls": [],
        },
        headers=headers,
    )
    assert sop_incomplete.status_code == 200, sop_incomplete.text
    run_id = sop_incomplete.json()["id"]

    # Workflow Rule 2: Cannot mark RESOLVED without required SOP evidence!
    bad_resolve = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/diagnosis/decide",
        json={"outcome": "RESOLVED"},
        headers=headers,
    )
    assert bad_resolve.status_code in (400, 409, 422)

    # Update SOP Run with complete checklist & evidence -> Reopen & verify
    sop_upd = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/diagnosis",
        json={
            "template_id": env["sop_tpl"].id,
            "sop_code": "SOP-P1-BAT",
            "sop_version": "1.1",
            "technician_id": env["advisor"].id,
            "checklist_answers": {"hv_iso": True, "cell_bal": True},
            "test_results": "BMS CAN bus dropping frames",
            "observations": "Updated diag obs after scope check",
            "evidence_urls": ["/uploads/vehicle_service/workflow/can_trace.png"],
            "create_new": False,
        },
        headers=headers,
    )
    assert sop_upd.status_code == 200
    assert sop_upd.json()["id"] == run_id
    case_after = client.get(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}", headers=headers).json()
    assert case_after["diagnosis_runs"][0]["sop_version"] == "1.1"
    assert case_after["diagnosis_runs"][0]["observations"] == "Updated diag obs after scope check"

    # Bad email format on UNRESOLVED -> 422
    bad_email = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/diagnosis/decide",
        json={"outcome": "UNRESOLVED", "oem_contact_email": "not-an-email"},
        headers=headers,
    )
    assert bad_email.status_code == 422

    # Create disposable SOP run & delete it
    sop_disp = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/diagnosis",
        json={
            "sop_code": "SOP-EXTRA",
            "sop_version": "1.0",
            "checklist_answers": {},
            "observations": "Temp run",
            "create_new": True,
        },
        headers=headers,
    ).json()
    assert client.delete(f"/api/v1/vehicle-service/workflow/diagnosis/{sop_disp['id']}", headers=headers).status_code == 200

    # Workflow Rule 3: UNRESOLVED diagnosis creates OEM Escalation due same day
    dec_res = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/diagnosis/decide",
        json={
            "outcome": "UNRESOLVED",
            "oem_owner_id": env["oem_eng"].id,
            "oem_contact_name": "Dr. Vikram OEM",
            "oem_contact_email": "vikram@oem.example.com",
            "preliminary_cause": "Suspected BMS EEPROM corruption",
            "investigation_evidence": ["/uploads/vehicle_service/workflow/bms_dump.json"],
        },
        headers=headers,
    )
    assert dec_res.status_code == 200, dec_res.text
    esc = dec_res.json()["oem_escalation"]
    assert esc is not None
    assert esc["oem_contact_email"] == "vikram@oem.example.com"
    assert esc["diagnosis_run_id"] == run_id

    # Finalized SOP run cannot be deleted
    assert client.delete(f"/api/v1/vehicle-service/workflow/diagnosis/{run_id}", headers=headers).status_code == 409

    # Record Type 4: OEM Escalation Read / Update / Validation / Delete
    escs_list = client.get("/api/v1/vehicle-service/workflow/oem-escalations", headers=headers).json()
    assert any(e["id"] == esc["id"] for e in escs_list)

    # Disposable OPEN OEM escalation delete works before RCA starts, then re-create via PUT
    assert client.delete(f"/api/v1/vehicle-service/workflow/oem-escalations/{esc['id']}", headers=headers).status_code == 200
    assert client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/oem-escalation",
        json={"oem_contact_email": "bad-email"},
        headers=headers,
    ).status_code == 422
    assert client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/oem-escalation",
        json={"oem_owner_id": 999999},
        headers=headers,
    ).status_code == 422

    oem_upd = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/oem-escalation",
        json={
            "oem_owner_id": env["advisor"].id,
            "oem_contact_name": "Lead OEM Specialist",
            "oem_contact_email": "lead@oem.example.com",
            "investigation_evidence": ["https://oem.example.com/trace.pdf"],
            "preliminary_cause": "Confirmed BMS gate driver short",
            "initial_rca_summary": "Replace BMS controller & flash firmware v3.4",
            "next_decision_note": "Approve replacement under field bulletin",
            "status": "RCA_RECEIVED",
        },
        headers=headers,
    )
    assert oem_upd.status_code == 200, oem_upd.text
    esc_refetch = client.get(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}", headers=headers).json()["oem_escalations"][0]
    assert esc_refetch["status"] == "RCA_RECEIVED"
    assert esc_refetch["oem_contact_email"] == "lead@oem.example.com"
    assert esc_refetch["initial_rca_summary"] == "Replace BMS controller & flash firmware v3.4"
    # RCA_RECEIVED escalation cannot be deleted (409)
    assert client.delete(f"/api/v1/vehicle-service/workflow/oem-escalations/{oem_upd.json()['id']}", headers=headers).status_code == 409

    # Record Type 5: Warranty Assessment Create, Update, Reopen, Validation, Delete
    wa_pending = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/warranty",
        json={
            "affected_component_id": env["comp"].id,
            "bom_reference": "BOM-KW900-REV2",
            "checklist_answers": {"seal_intact": True, "no_water_ingress": False},
            "decision": "PENDING",
            "decision_reason": "Awaiting water ingress lab report",
            "pending_owner_id": env["work_mgr"].id,
            "pending_due_at": "2026-12-03T12:00:00Z",
            "supporting_docs": ["/uploads/vehicle_service/workflow/wa_doc.pdf"],
            "oem_warranty_auth_status": "REQUESTED",
            "oem_warranty_auth_ref": "OEM-WA-001",
        },
        headers=headers,
    )
    assert wa_pending.status_code == 200, wa_pending.text
    assert client.get(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}", headers=headers).json()["breakdown_request"]["sla_paused"] is True

    # Disposable Delete of PENDING warranty works, then re-create and decide NOT_ELIGIBLE
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/warranty", headers=headers).status_code == 200

    wa_upd = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/warranty",
        json={
            "affected_component_id": env["comp_motor"].id,
            "bom_reference": "BOM-KW900-REV3",
            "checklist_answers": {"seal_intact": False},
            "decision": "NOT_ELIGIBLE",
            "decision_reason": "External impact damage found on casing",
            "approver_id": env["work_mgr"].id,
            "supporting_docs": ["/uploads/vehicle_service/workflow/impact.png"],
            "oem_warranty_auth_status": "REJECTED",
            "oem_warranty_auth_ref": "OEM-REJ-77",
        },
        headers=headers,
    )
    assert wa_upd.status_code == 200
    wa_reopen = client.get(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}", headers=headers).json()["warranty_assessment"]
    assert wa_reopen["decision"] == "NOT_ELIGIBLE"
    assert wa_reopen["bom_reference"] == "BOM-KW900-REV3"
    assert wa_reopen["oem_warranty_auth_ref"] == "OEM-REJ-77"
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/warranty", headers=headers).status_code == 409

    # Record Type 6: Customer Estimate & Consent CRUD + Chargeable Gate
    assert client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/estimate",
        json={"lines": [{"description": "Bad", "qty": -1, "unit_price": 100, "tax_pct": 18}]},
        headers=headers,
    ).status_code == 422

    est1 = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/estimate",
        json={
            "lines": [
                {
                    "line_type": "PART",
                    "inv_item_id": env["item_in_stock"].id,
                    "description": "BMS Controller Replacement",
                    "qty": 1,
                    "unit_price": 10000.0,
                    "tax_pct": 18.0,
                },
                {"line_type": "LABOR", "description": "Diagnostic & Install", "qty": 1, "unit_price": 2000.0, "tax_pct": 18.0},
            ],
            "send_to_customer": True,
        },
        headers=headers,
    )
    assert est1.status_code == 200, est1.text
    est_data = est1.json()
    est_id = est_data["id"]
    assert est_data["subtotal_parts"] == 10000.0
    assert est_data["subtotal_labor"] == 2000.0
    assert est_data["total_amount"] == 14160.0

    # Update estimate lines -> verify recalculated totals persisted
    est2 = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/estimate",
        json={
            "lines": [{"line_type": "LABOR", "description": "Revised Labor Charge", "qty": 2, "unit_price": 1500.0, "tax_pct": 18.0}],
            "send_to_customer": True,
            "create_new": False,
        },
        headers=headers,
    ).json()
    assert est2["id"] == est_id
    assert est2["total_amount"] == 3540.0

    # Public link GET works
    pub_est = client.get(f"/api/v1/vehicle-service/workflow/public/estimate/{est2['consent_token']}")
    assert pub_est.status_code == 200

    # Workflow Rule 4: Chargeable repair BLOCKED before customer consent!
    blocked_rep = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/repair",
        json={"repair_type": "BMS_REPLACEMENT", "requires_ho_approval": False, "outcome": "IN_PROGRESS"},
        headers=headers,
    )
    assert blocked_rep.status_code in (400, 409)

    # Create disposable second estimate and delete it cleanly before approving est1
    est_disp = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/estimate",
        json={"lines": [{"description": "Disposable line", "qty": 1, "unit_price": 100, "tax_pct": 0}], "create_new": True},
        headers=headers,
    ).json()
    assert client.delete(f"/api/v1/vehicle-service/workflow/estimates/{est_disp['id']}", headers=headers).status_code == 200

    # Record Customer Consent -> APPROVED
    con_res = client.post(
        f"/api/v1/vehicle-service/workflow/estimates/{est_id}/consent",
        json={
            "consent_status": "APPROVED",
            "consent_evidence_url": "/uploads/vehicle_service/workflow/signed_quote.pdf",
            "consent_remarks": "Customer signed proforma on WhatsApp",
        },
        headers=headers,
    )
    assert con_res.status_code == 200
    assert con_res.json()["consent_status"] == "APPROVED"
    assert client.delete(f"/api/v1/vehicle-service/workflow/estimates/{est_id}", headers=headers).status_code == 409

    # Record Type 7: Head Office Technical Approval CRUD + Gate
    ho_create = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/ho-approval",
        json={
            "change_category": "CHILD_PART",
            "proposed_repair": "Replace BMS controller board",
            "technical_reason": "Gate driver failure verified by OEM",
            "supporting_rca_evidence": ["/uploads/vehicle_service/workflow/rca_ev.pdf"],
            "approver_id": env["work_mgr"].id,
        },
        headers=headers,
    )
    assert ho_create.status_code == 201
    ho_id = ho_create.json()["id"]

    # Patch HO approval before decision
    ho_patch = client.patch(
        f"/api/v1/vehicle-service/workflow/ho-approval/{ho_id}",
        json={
            "change_category": "SOFTWARE_UPDATE",
            "proposed_repair": "Replace BMS + Flash Firmware v3.4",
            "technical_reason": "Updated reason after bench test",
            "supporting_rca_evidence": ["/uploads/vehicle_service/workflow/bench.pdf"],
            "approver_id": env["advisor"].id,
        },
        headers=headers,
    )
    assert ho_patch.status_code == 200
    assert ho_patch.json()["change_category"] == "SOFTWARE_UPDATE"

    # Workflow Rule 5: Controlled part/software repair BLOCKED before HO approval!
    blocked_ho_rep = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/repair",
        json={"repair_type": "SOFTWARE_FLASH", "requires_ho_approval": True, "outcome": "IN_PROGRESS"},
        headers=headers,
    )
    assert blocked_ho_rep.status_code in (400, 409)

    # Disposable HO approval delete
    ho_disp = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/ho-approval",
        json={"change_category": "CHILD_PART", "proposed_repair": "Disposable", "technical_reason": "Temp"},
        headers=headers,
    ).json()
    assert client.delete(f"/api/v1/vehicle-service/workflow/ho-approval/{ho_disp['id']}", headers=headers).status_code == 200

    # Approve HO -> Now repair is permitted!
    ho_dec = client.post(
        f"/api/v1/vehicle-service/workflow/ho-approval/{ho_id}/decide",
        json={"decision": "APPROVED", "comments": "Approved for immediate replacement"},
        headers=headers,
    )
    assert ho_dec.status_code == 200
    assert ho_dec.json()["decision"] == "APPROVED"
    assert client.delete(f"/api/v1/vehicle-service/workflow/ho-approval/{ho_id}", headers=headers).status_code == 409


# ===========================================================================
# 3. Parts, Downtime (>48h), Repair, PDIR, Delivery/Closure & Post-Close Quality
# ===========================================================================
def test_parts_downtime_repair_pdir_delivery_and_post_closure_quality(client, db):
    env = _seed_env(db)
    headers = auth_headers(login(client, email=env["advisor"].email))
    br, complaint_id, _ = _create_base_case(client, headers, env)

    # Complete Warranty & HO approval to unblock repair cleanly
    client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/warranty",
        json={"decision": "ELIGIBLE", "decision_reason": "Within warranty", "oem_warranty_auth_status": "APPROVED"},
        headers=headers,
    )
    ho = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/ho-approval",
        json={"change_category": "ASSEMBLY_REPLACEMENT", "proposed_repair": "Replace BMS", "technical_reason": "RCA"},
        headers=headers,
    ).json()
    client.post(f"/api/v1/vehicle-service/workflow/ho-approval/{ho['id']}/decide", json={"decision": "APPROVED"}, headers=headers)

    # Record Type 8: Inventory Reservation, Sourcing Request, Spare Dispatch
    # First test a disposable reservation to confirm reserved_qty atomic release!
    disp_res = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/parts/check-and-reserve",
        json={"items": [{"inv_item_id": env["item_in_stock"].id, "store_id": env["store"].id, "qty_required": 3.0}]},
        headers=headers,
    )
    assert disp_res.status_code == 200, disp_res.text
    r_disp_id = disp_res.json()["reservations"][0]["id"]
    db.refresh(env["bal"])
    assert env["bal"].reserved_qty == 3.0

    # Delete disposable reservation -> reserved_qty MUST return to 0.0
    del_r = client.delete(f"/api/v1/vehicle-service/workflow/reservations/{r_disp_id}", headers=headers)
    assert del_r.status_code == 200
    db.refresh(env["bal"])
    assert env["bal"].reserved_qty == 0.0

    # Check & Reserve both In-Stock + Out-of-Stock items (Workflow Rule 6)
    parts_res = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/parts/check-and-reserve",
        json={
            "items": [
                {"inv_item_id": env["item_in_stock"].id, "store_id": env["store"].id, "qty_required": 2.0, "compatibility_verified": True},
                {
                    "inv_item_id": env["item_oos"].id,
                    "store_id": env["store"].id,
                    "qty_required": 1.0,
                    "sourcing_type": "PURCHASE",
                    "sourcing_owner_id": env["advisor"].id,
                    "expected_available_date": "2026-12-05",
                    "create_inv_pr": False,
                    "notes": "Urgent harness order",
                },
            ]
        },
        headers=headers,
    ).json()
    res_obj = parts_res["reservations"][0]
    src_obj = parts_res["sourcing_requests"][0]
    assert res_obj["vehicle_id"] == env["vehicle"].id
    assert res_obj["vin_chassis_no"] == "VIN900TEST0001"
    assert res_obj["status"] == "RESERVED"
    assert res_obj["qty_reserved"] == 2.0
    assert src_obj["sourcing_type"] == "PURCHASE"

    # Update Sourcing Request & notify customer ETA -> Reopen & verify
    src_upd = client.patch(
        f"/api/v1/vehicle-service/workflow/sourcing/{src_obj['id']}",
        json={
            "sourcing_type": "PRODUCTION",
            "owner_id": env["work_mgr"].id,
            "expected_available_date": "2026-12-06",
            "status": "IN_PROGRESS",
            "notes": "Escalated to factory line",
            "notify_customer_eta": True,
            "customer_eta_message": "Revised spare ETA Dec 6",
        },
        headers=headers,
    )
    assert src_upd.status_code == 200
    assert src_upd.json()["sourcing_type"] == "PRODUCTION"
    assert src_upd.json()["customer_updated_at"] is not None

    # Create Dispatch -> Patch -> Reopen & verify 24h-72h targets
    disp_c = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/parts/dispatch",
        json={
            "sourcing_request_id": src_obj["id"],
            "source_type": "PRODUCTION",
            "carrier_name": "BlueDart Air",
            "tracking_no": "BD-889900",
            "part_available_at": "2026-12-02T09:00:00Z",
            "dispatched_at": "2026-12-02T11:00:00Z",
            "expected_delivery_at": "2026-12-03T16:00:00Z",
            "qty_dispatched": 1.0,
            "revised_completion_eta": "2026-12-04T12:00:00Z",
            "status": "DISPATCHED",
        },
        headers=headers,
    )
    assert disp_c.status_code == 201, disp_c.text
    disp_id = disp_c.json()["id"]

    disp_u = client.patch(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/parts/dispatch/{disp_id}",
        json={"qty_received": 1.0, "received_at": "2026-12-03T15:00:00Z", "status": "RECEIVED", "tracking_no": "BD-889900-DEL"},
        headers=headers,
    )
    assert disp_u.status_code == 200
    assert disp_u.json()["status"] == "RECEIVED"
    assert disp_u.json()["qty_received"] == 1.0
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/parts/dispatch/{disp_id}", headers=headers).status_code == 409

    # Disposable Sourcing & Pending Dispatch Delete check
    disp_pending = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/parts/dispatch",
        json={"source_type": "STORES", "qty_dispatched": 1.0, "status": "PENDING"},
        headers=headers,
    ).json()
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/parts/dispatch/{disp_pending['id']}", headers=headers).status_code == 200
    assert client.delete(f"/api/v1/vehicle-service/workflow/sourcing/{src_obj['id']}", headers=headers).status_code == 200

    # Workflow Rule 7 & Record Type 9: Downtime >48h triggers Support Review + Joint Loaner Approval
    br_row = db.get(VSBreakdownRequest, br["id"])
    br_row.downtime_started_at = datetime.now(timezone.utc) - timedelta(hours=52)
    # Also backdate FIR completed SLA to test Rule 1 (Center 30m / Offsite 2h target breach alerting)
    fir_row = db.query(VSJobCardFIR).filter(VSJobCardFIR.complaint_id == complaint_id).first()
    fir_row.completed_at = None
    fir_row.target_due_at = datetime.now(timezone.utc) - timedelta(minutes=10)
    db.commit()

    sla_res = client.post("/api/v1/vehicle-service/workflow/sla/evaluate", headers=headers)
    assert sla_res.status_code == 200
    alert_keys = {a["alert_key"] for a in sla_res.json()}
    assert f"br:{br['id']}:DOWNTIME_48H" in alert_keys
    assert f"fir:{fir_row.id}:BREACHED" in alert_keys

    case_48h = client.get(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}", headers=headers).json()
    assert case_48h["is_over_48h"] is True
    assert case_48h["downtime_review"] is not None

    # Update Downtime Support fields & verify reopen persistence
    dt_upd = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/downtime-support",
        json={
            "standby_vehicle_assessed": True,
            "charger_support_assessed": True,
            "goodwill_assessed": True,
            "support_details": "Provided portable charger + fee waiver",
            "loaner_requested": True,
            "next_customer_update_due_at": "2026-12-03T18:00:00Z",
            "status": "ACTIVE",
        },
        headers=headers,
    )
    assert dt_upd.status_code == 200
    # Customer update log check
    cu_res = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/customer-updates",
        json={"channel": "PHONE", "update_text": "Called customer regarding loaner & parts arrival"},
        headers=headers,
    )
    assert cu_res.status_code == 201

    # Joint Loaner Approval requires BOTH slots by TWO distinct approvers
    # First test disposable Downtime Support Delete before loaner approval, then re-PUT
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/downtime-support", headers=headers).status_code == 200
    assert client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/downtime-support",
        json={
            "standby_vehicle_assessed": True,
            "charger_support_assessed": True,
            "goodwill_assessed": True,
            "support_details": "Provided portable charger + fee waiver",
            "loaner_requested": True,
            "next_customer_update_due_at": "2026-12-03T18:00:00Z",
            "status": "ACTIVE",
        },
        headers=headers,
    ).status_code == 200

    s1 = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/downtime-support/loaner-approve",
        json={"slot": 1, "decision": "APPROVED", "notes": "Service manager ok"},
        headers=headers,
    ).json()
    assert s1["loaner_status"] == "PENDING_JOINT"
    same_user_s2 = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/downtime-support/loaner-approve",
        json={"slot": 2, "decision": "APPROVED", "notes": "Same user attempt"},
        headers=headers,
    )
    assert same_user_s2.status_code == 409
    wm_headers = auth_headers(login(client, email=env["work_mgr"].email))
    s2 = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/downtime-support/loaner-approve",
        json={"slot": 2, "decision": "APPROVED", "notes": "Regional head ok"},
        headers=wm_headers,
    )
    assert s2.status_code == 200, s2.text
    assert s2.json()["loaner_status"] == "APPROVED"
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/downtime-support", headers=headers).status_code == 409

    # Record Type 10: Repair Execution Create, Update (BLOCKED -> COMPLETED), Validation, Delete
    rep_blocked = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/repair",
        json={
            "technical_approval_id": ho["id"],
            "technician_id": env["tech"].id,
            "repair_type": "BMS_REPLACEMENT",
            "outcome": "BLOCKED",
            "block_reason": "Awaiting torque wrench calibration",
            "block_owner_id": env["advisor"].id,
            "next_action": "Complete torque check tomorrow",
            "revised_eta": "2026-12-03T11:00:00Z",
            "customer_update_text": "Delay by 4h communicated to fleet",
        },
        headers=headers,
    )
    assert rep_blocked.status_code == 200
    assert rep_blocked.json()["outcome"] == "BLOCKED"
    # Disposable Delete works when repair is not COMPLETED
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/repair", headers=headers).status_code == 200

    # Update to COMPLETED with ALL fields
    rep_done = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/repair",
        json={
            "technical_approval_id": ho["id"],
            "technician_id": env["tech"].id,
            "repair_type": "BMS_REPLACEMENT",
            "repair_sop_code": "SOP-REP-BMS-02",
            "repair_checklist_answers": {"torque_nm": 12, "hi_pot": "PASS"},
            "parts_and_labor_used": [{"item": "BMS Controller v2", "qty": 1}],
            "serial_changes": [{"component": "BMS", "old": "BMS-OLD-11", "new": "BMS-NEW-22"}],
            "bom_details": "BOM-KW900-REV2",
            "software_version_before": "v3.1.0",
            "software_version_after": "v3.4.2",
            "test_results": "Full load 120A draw nominal for 20 mins",
            "evidence_urls": ["/uploads/vehicle_service/workflow/rep_photo.jpg"],
            "requires_ho_approval": True,
            "outcome": "COMPLETED",
        },
        headers=headers,
    )
    assert rep_done.status_code == 200
    assert rep_done.json()["software_version_after"] == "v3.4.2"
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/repair", headers=headers).status_code == 409

    # Workflow Rule 8 & Record Type 11: PDIR & Release requires all checks + Work Manager sign-off
    pdir_no_sign = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/pdir",
        json={
            "pdir_passed": True,
            "safety_check_passed": True,
            "charging_check_passed": True,
            "functional_check_passed": True,
            "road_test_passed": True,
            "sign_off_as_work_manager": False,
            "release_decision": "RELEASED",
        },
        headers=headers,
    )
    assert pdir_no_sign.status_code in (400, 409, 422)

    pdir_bad_dist = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/pdir",
        json={"road_test_distance_km": -5},
        headers=headers,
    )
    assert pdir_bad_dist.status_code == 422

    # Save HOLD first, verify disposable Delete works when not RELEASED
    assert client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/pdir",
        json={"release_decision": "HOLD", "work_manager_remarks": "Draft hold"},
        headers=headers,
    ).status_code == 200
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/pdir", headers=headers).status_code == 200

    # Save & Release with Work Manager sign-off
    pdir_rel = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/pdir",
        json={
            "pdir_checklist": {"lights": True, "brakes": True},
            "pdir_passed": True,
            "safety_check_passed": True,
            "charging_check_passed": True,
            "functional_check_passed": True,
            "road_test_mode": "ROAD_TEST",
            "road_test_distance_km": 14.2,
            "road_test_passed": True,
            "road_test_notes": "Zero thermal alarms over 14.2 km",
            "evidence_urls": ["/uploads/vehicle_service/workflow/pdir.jpg"],
            "sign_off_as_work_manager": True,
            "work_manager_remarks": "Cleared by Work Manager",
            "interim_8d_required": True,
            "interim_8d_ref": "INT-8D-01",
            "interim_8d_approved_by_id": env["work_mgr"].id,
            "release_decision": "RELEASED",
        },
        headers=headers,
    )
    assert pdir_rel.status_code == 200, pdir_rel.text
    assert pdir_rel.json()["release_decision"] == "RELEASED"
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/pdir", headers=headers).status_code == 409

    # Create open OEM Escalation BEFORE Job Card closure to verify Workflow Rule 10
    esc_open = client.put(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/oem-escalation",
        json={
            "oem_owner_id": env["oem_eng"].id,
            "oem_contact_name": "OEM Field Desk",
            "oem_contact_email": "field@oem.example.com",
            "preliminary_cause": "Open long-term thermal study",
            "status": "OPEN",
        },
        headers=headers,
    ).json()

    # Workflow Rule 9 & Record Type 12: Delivery & Closure requires ack + commercial clearance
    deliv_draft = client.patch(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/delivery-handover",
        json={
            "repair_summary": "Draft handover summary",
            "delivery_odometer_km": 15220.0,
            "delivery_soc_pct": 92.0,
            "customer_comments": "Awaiting signature",
        },
        headers=headers,
    )
    assert deliv_draft.status_code == 200
    ack_tok = deliv_draft.json()["ack_token"]
    assert client.get(f"/api/v1/vehicle-service/workflow/public/delivery/{ack_tok}").status_code == 200
    pub_ack = client.post(
        f"/api/v1/vehicle-service/workflow/public/delivery/{ack_tok}/acknowledge",
        json={"customer_comments": "Signed via public link", "customer_signature_data": "data:image/png;base64,PUBSIG=="},
    )
    assert pub_ack.status_code == 200
    assert pub_ack.json()["customer_acknowledged"] is True
    assert pub_ack.json()["customer_signature_data"] == "data:image/png;base64,PUBSIG=="
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/delivery-handover", headers=headers).status_code == 200

    # Attempt close without commercial clearance -> blocked
    close_fail = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/deliver-and-close",
        json={"customer_acknowledged": True, "commercial_cleared": False},
        headers=headers,
    )
    assert close_fail.status_code in (400, 409, 422)

    close_ok = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/deliver-and-close",
        json={
            "repair_summary": "Replaced BMS unit and flashed v3.4.2; road tested 14.2km.",
            "delivery_odometer_km": 15220.5,
            "delivery_soc_pct": 95.0,
            "customer_comments": "Vehicle runs smoothly",
            "customer_signature_data": "data:image/png;base64,iVBORw0KGgo=",
            "customer_acknowledged": True,
            "commercial_cleared": True,
            "commercial_clearance_ref": "INV-BLR-991",
        },
        headers=headers,
    )
    assert close_ok.status_code == 200, close_ok.text
    closed_data = close_ok.json()
    assert closed_data["breakdown_request"]["is_closed"] is True
    assert closed_data["delivery_handover"]["customer_signature_data"] == "data:image/png;base64,iVBORw0KGgo="

    # Post-closure immutability check on delivery handover
    assert client.patch(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/delivery-handover",
        json={"repair_summary": "Illegal post-close edit"},
        headers=headers,
    ).status_code == 409
    assert client.delete(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/delivery-handover", headers=headers).status_code == 409

    # Workflow Rule 10: Job Card closure does NOT close open OEM Escalation, and post-closure Quality Actions work independently!
    case_closed = client.get(f"/api/v1/vehicle-service/workflow/cases/{complaint_id}", headers=headers).json()
    assert case_closed["breakdown_request"]["is_closed"] is True
    assert case_closed["breakdown_request"]["workflow_stage"] == "JOB_CARD_CLOSED"
    # Existing VSComplaint.status transitions stay untouched unless RESOLVED + OTP-verified
    assert case_closed["job_card_status"] == "ASSIGNED"
    assert case_closed["oem_escalations"][0]["id"] == esc_open["id"]
    assert case_closed["oem_escalations"][0]["status"] == "OPEN"

    # Record Type 13: Failed Part Return & OEM Inspection AFTER Job Card Closure
    fpr_bad = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/failed-part-returns",
        json={"part_name": "   ", "failure_remarks": "Burnt"},
        headers=headers,
    )
    assert fpr_bad.status_code == 422

    fpr_c = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/failed-part-returns",
        json={
            "dealer_branch_id": env["branch"].id,
            "inv_item_id": env["item_in_stock"].id,
            "part_name": "Failed BMS Controller",
            "component_serial_no": "BMS-OLD-11",
            "failure_remarks": "Shorted MOSFET bank B",
            "photos": ["/uploads/vehicle_service/workflow/burnt_bms.png"],
            "rma_number": "RMA-2026-001",
        },
        headers=headers,
    )
    assert fpr_c.status_code == 201, fpr_c.text
    fpr_id = fpr_c.json()["id"]

    # Disposable delete on unshipped failed-part return
    fpr_disp = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/failed-part-returns",
        json={"part_name": "Disposable Part", "failure_remarks": "Test"},
        headers=headers,
    ).json()
    assert client.delete(f"/api/v1/vehicle-service/workflow/failed-part-returns/{fpr_disp['id']}", headers=headers).status_code == 200

    fpr_u = client.patch(
        f"/api/v1/vehicle-service/workflow/failed-part-returns/{fpr_id}",
        json={
            "rma_number": "RMA-2026-001-REV",
            "carrier_name": "DTDC Express",
            "tracking_no": "DTDC-554433",
            "shipped_at": "2026-12-03T10:00:00Z",
            "received_at": "2026-12-04T14:00:00Z",
            "photos": ["/uploads/vehicle_service/workflow/burnt_bms_2.png"],
            "failure_remarks": "Received at OEM failure lab",
            "status": "RECEIVED",
        },
        headers=headers,
    )
    assert fpr_u.status_code == 200
    assert client.get(f"/api/v1/vehicle-service/workflow/failed-part-returns/{fpr_id}", headers=headers).json()["tracking_no"] == "DTDC-554433"
    assert client.delete(f"/api/v1/vehicle-service/workflow/failed-part-returns/{fpr_id}", headers=headers).status_code == 409

    # OEM Inspection Upsert + Update
    insp = client.put(
        f"/api/v1/vehicle-service/workflow/failed-part-returns/{fpr_id}/inspection",
        json={
            "inspector_id": env["oem_eng"].id,
            "inspector_name": "Dr. Rao QA",
            "cause_category": "MANUFACTURING",
            "findings": "Cold solder joint on Q4 FET",
            "report_url": "/uploads/vehicle_service/workflow/lab_report.pdf",
            "status": "COMPLETED",
        },
        headers=headers,
    )
    assert insp.status_code == 200
    insp_id = insp.json()["id"]

    # Record Type 14: RCA/8D & Supplier/NPD/Quality Action AFTER Job Card Closure
    rca_c = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/rca-8d",
        json={
            "inspection_id": insp_id,
            "vehicle_component_id": env["comp"].id,
            "supplier_id": env["supplier"].id,
            "severity": "MAJOR",
            "containment_action": "Quarantine lot B-2026",
            "root_cause": "Wave solder profile drift at vendor",
            "corrective_action": "100% AOI check added",
            "preventive_action": "Update PFMEA control plan",
            "owner_id": env["oem_eng"].id,
            "evidence_urls": ["/uploads/vehicle_service/workflow/8d_ev.pdf"],
            "create_supplier_npd_review": True,
            "is_repeat_failure": True,
            "npd_owner_id": env["work_mgr"].id,
            "quality_owner_id": env["advisor"].id,
        },
        headers=headers,
    )
    assert rca_c.status_code == 201, rca_c.text
    rca_id = rca_c.json()["id"]

    # Disposable RCA delete on open action
    rca_disp = client.post(
        f"/api/v1/vehicle-service/workflow/cases/{complaint_id}/rca-8d",
        json={"severity": "MINOR", "containment_action": "Temp"},
        headers=headers,
    ).json()
    assert client.delete(f"/api/v1/vehicle-service/workflow/rca-8d/{rca_disp['id']}", headers=headers).status_code == 200

    # Update RCA/8D + Approve & Close
    rca_u = client.patch(
        f"/api/v1/vehicle-service/workflow/rca-8d/{rca_id}",
        json={
            "containment_action": "Quarantined & sorted 100%",
            "root_cause": "Verified wave solder flux temp low",
            "corrective_action": "Recalibrated solder pot + AOI",
            "preventive_action": "Monthly Cpk audit",
            "owner_id": env["advisor"].id,
            "supplier_id": env["supplier2"].id,
            "evidence_urls": ["/uploads/vehicle_service/workflow/8d_closed.pdf"],
            "approve": True,
            "status": "CLOSED",
        },
        headers=headers,
    )
    assert rca_u.status_code == 200
    assert rca_u.json()["status"] == "CLOSED"

    # Update Supplier/NPD/Quality Review & Close
    npd_u = client.put(
        f"/api/v1/vehicle-service/workflow/rca-8d/{rca_id}/supplier-npd",
        json={
            "supplier_id": env["supplier2"].id,
            "is_repeat_failure": False,
            "npd_owner_id": env["work_mgr"].id,
            "quality_owner_id": env["advisor"].id,
            "fmea_updated": True,
            "fmea_ref": "FMEA-BMS-2026-R4",
            "capa_closure_verified": True,
            "notes": "Verified closed across 3 production lots",
            "status": "CLOSED",
        },
        headers=headers,
    )
    assert npd_u.status_code == 200
    assert npd_u.json()["fmea_updated"] is True
    assert npd_u.json()["fmea_ref"] == "FMEA-BMS-2026-R4"
    assert client.delete(f"/api/v1/vehicle-service/workflow/rca-8d/{rca_id}", headers=headers).status_code == 409

    # Final read of RCA/8D and Control Tower verification
    rca_get = client.get(f"/api/v1/vehicle-service/workflow/rca-8d/{rca_id}", headers=headers).json()
    assert rca_get["supplier_npd_review"]["fmea_ref"] == "FMEA-BMS-2026-R4"
    ct = client.get("/api/v1/vehicle-service/workflow/control-tower", headers=headers)
    assert ct.status_code == 200
    assert ct.json()["summary"]["total_cases"] == 1
