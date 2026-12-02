from datetime import datetime, timedelta, timezone
import uuid

from app.models import UserRole
from app.models.inventory import InvBin, InvItem, InvLocation, InvStockBalance, InvStore
from app.models.vehicle_service import VSComplaint, VSVehicle
from app.models.vs_breakdown_workflow import (
    VSBreakdownRequest,
    VSFailedPartReturn,
    VSRCA8DAction,
)
from app.services.vs_sla_monitor import evaluate_vs_slas
from tests.conftest import auth_headers, login, make_user


def _setup_inventory(db):
    store = InvStore(name="Center Store", code="CS-01")
    db.add(store)
    db.flush()
    loc = InvLocation(store_id=store.id, name="Rack A", code="R-A")
    db.add(loc)
    db.flush()
    bn = InvBin(location_id=loc.id, name="Bin 1", code="B-1")
    db.add(bn)
    item_in_stock = InvItem(sku="PART-BMS-01", name="BMS Controller", purchase_price=1000, sales_price=1500)
    item_shortage = InvItem(sku="PART-MTR-01", name="BLDC Motor", purchase_price=5000, sales_price=7000)
    db.add_all([item_in_stock, item_shortage])
    db.flush()
    bal = InvStockBalance(
        item_id=item_in_stock.id,
        store_id=store.id,
        location_id=loc.id,
        bin_id=bn.id,
        qty=3.0,
        reserved_qty=0.0,
        avg_cost=1000.0,
    )
    db.add(bal)
    db.commit()
    return store, item_in_stock, item_shortage


def test_fir_timing_and_resolved_diagnosis_to_pdir_delivery_and_independent_quality(client, db):
    advisor = make_user("advisor@kim.com", UserRole.ADMIN, "Advisor")
    tech = make_user("tech@kim.com", UserRole.ADMIN, "Technician")
    manager = make_user("wm@kim.com", UserRole.ADMIN, "Work Manager")
    db.add_all([advisor, tech, manager])
    db.commit()

    h_adv = auth_headers(login(client, email=advisor.email))
    h_wm = auth_headers(login(client, email=manager.email))
    wf_base = "/api/v1/vehicle-service/workflow"

    # Configure SOP template
    sop_res = client.post(
        f"{wf_base}/sop-templates",
        json={
            "code": "SOP-P1-BAT",
            "name": "P1 Battery Diagnostics",
            "priority_scope": "P1",
            "version": "1.2",
            "checklist_schema": [
                {"key": "pack_voltage", "label": "Check pack voltage", "required": True, "evidence_required": True}
            ],
        },
        headers=h_adv,
    )
    assert sop_res.status_code == 201, sop_res.text
    sop_id = sop_res.json()["id"]

    # Stage 1: Breakdown Request
    br_res = client.post(
        f"{wf_base}/breakdown-requests",
        json={
            "report_channel": "RSA",
            "priority": "P1",
            "assigned_advisor_id": advisor.id,
            "customer_name": "Rohan Motors",
            "customer_phone": "9876543210",
            "reported_by_name": "Rohan",
            "reported_by_phone": "9876543210",
            "vin_chassis_no": "VIN-KON-001",
            "vehicle_reg_no": "MH12EV1001",
            "retrofit_kit_no": "KIT-990",
            "battery_serial_no": "BAT-SN-77",
            "motor_serial_no": "MOT-SN-88",
            "breakdown_location": "Pune Highway Km 12",
            "odometer_km": 4200,
            "battery_soc_pct": 18,
            "voc_description": "Vehicle immobilized mid-route",
        },
        headers=h_adv,
    )
    assert br_res.status_code == 201, br_res.text
    br_id = br_res.json()["id"]
    assert br_res.json()["workflow_stage"] == "BREAKDOWN_RECEIVED"

    # Simulate pre-FIR SLA breach & verify alert creation
    br_obj = db.get(VSBreakdownRequest, br_id)
    br_obj.response_timer_started_at = datetime.now(timezone.utc) - timedelta(minutes=45)
    db.commit()
    alerts = evaluate_vs_slas(db)
    db.commit()
    assert any(a.stage == "BREAKDOWN_RECEIVED" and a.level == "BREACHED" for a in alerts)

    # Stage 2: Create FIR & Job Card (Offsite -> 2h target)
    jc_res = client.post(
        f"{wf_base}/breakdown-requests/{br_id}/create-job-card",
        json={
            "technician_id": tech.id,
            "service_mode": "OFFSITE",
            "initial_observations": "BMS cutoff triggered on cell bank 3",
            "odometer_km": 4200,
            "battery_soc_pct": 18,
            "fault_codes": ["BMS-104"],
            "mark_completed": True,
        },
        headers=h_adv,
    )
    assert jc_res.status_code == 201, jc_res.text
    cid = jc_res.json()["complaint_id"]
    assert jc_res.json()["fir"]["service_mode"] == "OFFSITE"
    # Existing VSComplaint status flow stays intact
    comp_res = client.get(f"/api/v1/vehicle-service/complaints/{cid}", headers=h_adv)
    assert comp_res.status_code == 200
    assert comp_res.json()["status"] == "ASSIGNED"

    # Stage 3: Diagnosis SOP completeness gate
    save_incomplete = client.put(
        f"{wf_base}/cases/{cid}/diagnosis",
        json={
            "template_id": sop_id,
            "checklist_answers": {"pack_voltage": True},
            "test_results": "Voltage 48.2V",
            "observations": "Connector loose",
            "evidence_urls": [],  # missing required evidence!
        },
        headers=h_adv,
    )
    assert save_incomplete.status_code == 200
    assert save_incomplete.json()["is_complete"] is False

    blocked_resolve = client.post(
        f"{wf_base}/cases/{cid}/diagnosis/decide",
        json={"outcome": "RESOLVED"},
        headers=h_adv,
    )
    assert blocked_resolve.status_code == 409

    # Complete evidence -> Resolved -> PDIR
    client.put(
        f"{wf_base}/cases/{cid}/diagnosis",
        json={
            "template_id": sop_id,
            "checklist_answers": {"pack_voltage": True},
            "test_results": "Voltage nominal after torque",
            "observations": "Loose terminal re-torqued",
            "evidence_urls": ["/uploads/vehicle_service/workflow/test.jpg"],
        },
        headers=h_adv,
    )
    ok_resolve = client.post(
        f"{wf_base}/cases/{cid}/diagnosis/decide",
        json={"outcome": "RESOLVED"},
        headers=h_adv,
    )
    assert ok_resolve.status_code == 200, ok_resolve.text

    # Stage 13 must fail before Stage 12 PDIR sign-off
    blocked_close = client.post(
        f"{wf_base}/cases/{cid}/deliver-and-close",
        json={"commercial_cleared": True, "customer_acknowledged": True},
        headers=h_adv,
    )
    assert blocked_close.status_code == 409

    # Stage 12: PDIR + Work Manager Sign-off + Release
    pdir_res = client.put(
        f"{wf_base}/cases/{cid}/pdir",
        json={
            "pdir_passed": True,
            "safety_check_passed": True,
            "charging_check_passed": True,
            "functional_check_passed": True,
            "road_test_mode": "ROADSIDE_ALTERNATIVE",
            "road_test_passed": True,
            "road_test_notes": "Approved roadside bench test",
            "sign_off_as_work_manager": True,
            "release_decision": "RELEASED",
        },
        headers=h_wm,
    )
    assert pdir_res.status_code == 200, pdir_res.text
    assert pdir_res.json()["release_decision"] == "RELEASED"

    # Stage 14 & 15: Create independent quality actions before Job Card closure
    fpr_res = client.post(
        f"{wf_base}/cases/{cid}/failed-part-returns",
        json={
            "part_name": "HV Harness Lug",
            "component_serial_no": "HAR-009",
            "failure_remarks": "Loose crimp",
            "rma_number": "RMA-5001",
        },
        headers=h_adv,
    )
    assert fpr_res.status_code == 201, fpr_res.text
    fpr_id = fpr_res.json()["id"]

    rca_res = client.post(
        f"{wf_base}/cases/{cid}/rca-8d",
        json={
            "severity": "MINOR",
            "containment_action": "Inspect batch",
            "owner_id": advisor.id,
            "create_supplier_npd_review": True,
            "is_repeat_failure": True,
            "npd_owner_id": manager.id,
            "quality_owner_id": advisor.id,
        },
        headers=h_adv,
    )
    assert rca_res.status_code == 201, rca_res.text
    rca_id = rca_res.json()["id"]

    # Stage 13: Commercial clearance + customer acknowledgment required
    no_comm = client.post(
        f"{wf_base}/cases/{cid}/deliver-and-close",
        json={"commercial_cleared": False, "customer_acknowledged": True},
        headers=h_adv,
    )
    assert no_comm.status_code == 409

    closed_jc = client.post(
        f"{wf_base}/cases/{cid}/deliver-and-close",
        json={
            "repair_summary": "Terminal re-torqued and tested",
            "delivery_odometer_km": 4205,
            "delivery_soc_pct": 85,
            "commercial_cleared": True,
            "commercial_clearance_ref": "INV-CLEAR-01",
            "customer_acknowledged": True,
            "customer_signature_data": "Signed digitally by Rohan",
        },
        headers=h_adv,
    )
    assert closed_jc.status_code == 200, closed_jc.text
    assert closed_jc.json()["breakdown_request"]["workflow_stage"] == "JOB_CARD_CLOSED"
    assert closed_jc.json()["breakdown_request"]["is_closed"] is True

    # Confirm linked Failed-Part Return and RCA/8D remain OPEN and close independently after JC close
    db.expire_all()
    assert db.get(VSFailedPartReturn, fpr_id).status == "RMA_ISSUED"
    assert db.get(VSRCA8DAction, rca_id).status == "OPEN"

    insp_res = client.put(
        f"{wf_base}/failed-part-returns/{fpr_id}/inspection",
        json={"cause_category": "SUPPLIER", "findings": "Crimping die worn", "status": "COMPLETED"},
        headers=h_wm,
    )
    assert insp_res.status_code == 200
    assert insp_res.json()["status"] == "COMPLETED"

    npd_res = client.put(
        f"{wf_base}/rca-8d/{rca_id}/supplier-npd",
        json={"fmea_updated": True, "fmea_ref": "FMEA-2026-09", "capa_closure_verified": True, "status": "CLOSED"},
        headers=h_wm,
    )
    assert npd_res.status_code == 200
    assert npd_res.json()["status"] == "CLOSED"

    rca_close = client.patch(
        f"{wf_base}/rca-8d/{rca_id}",
        json={
            "corrective_action": "Replaced crimp die",
            "preventive_action": "100% pull test added",
            "approve": True,
            "status": "CLOSED",
        },
        headers=h_wm,
    )
    assert rca_close.status_code == 200
    assert rca_close.json()["status"] == "CLOSED"

    # Stage 16: Search by VIN, reg, kit, battery serial, motor serial
    for q in ("VIN-KON-001", "MH12EV1001", "KIT-990", "BAT-SN-77", "MOT-SN-88"):
        ct = client.get(f"{wf_base}/control-tower?search={q}", headers=h_adv)
        assert ct.status_code == 200
        assert len(ct.json()["items"]) == 1


def test_unresolved_escalation_consent_ho_approval_parts_and_48h_joint_loaner(client, db):
    u1 = make_user("oem@kim.com", UserRole.ADMIN, "OEM Lead")
    u2 = make_user("ho@kim.com", UserRole.ADMIN, "HO Approver")
    db.add_all([u1, u2])
    db.commit()
    store, item_in_stock, item_shortage = _setup_inventory(db)

    h1 = auth_headers(login(client, email=u1.email))
    h2 = auth_headers(login(client, email=u2.email))
    wf_base = "/api/v1/vehicle-service/workflow"

    br = client.post(
        f"{wf_base}/breakdown-requests",
        json={
            "report_channel": "DEALER",
            "priority": "P1",
            "customer_name": "Fleet X",
            "customer_phone": "9998887776",
            "reported_by_name": "Fleet Manager",
            "reported_by_phone": "9998887776",
            "vin_chassis_no": "VIN-FLEET-48",
            "vehicle_reg_no": "KA01EV4800",
            "breakdown_location": "Bengaluru Depot",
            "voc_description": "Traction motor stall",
        },
        headers=h1,
    ).json()

    jc = client.post(
        f"{wf_base}/breakdown-requests/{br['id']}/create-job-card",
        json={"technician_id": u1.id, "service_mode": "CENTER", "initial_observations": "Motor phase fault"},
        headers=h1,
    ).json()
    cid = jc["complaint_id"]

    # Stage 3 -> Unresolved -> Stage 4 OEM Escalation
    client.put(
        f"{wf_base}/cases/{cid}/diagnosis",
        json={
            "sop_code": "SOP-P1-MTR",
            "sop_version": "1.0",
            "test_results": "Phase short",
            "observations": "Motor stator short",
            "evidence_urls": ["/uploads/vehicle_service/workflow/m1.png"],
        },
        headers=h1,
    )
    esc = client.post(
        f"{wf_base}/cases/{cid}/diagnosis/decide",
        json={"outcome": "UNRESOLVED", "oem_owner_id": u1.id, "preliminary_cause": "Insulation breakdown"},
        headers=h1,
    )
    assert esc.status_code == 200
    assert esc.json()["oem_escalation"]["escalation_no"].startswith("OEM-")

    # Submit Initial RCA
    client.put(
        f"{wf_base}/cases/{cid}/oem-escalation",
        json={"initial_rca_summary": "Winding moisture ingress confirmed"},
        headers=h1,
    )

    # Stage 5: Warranty -> NOT_ELIGIBLE (routes to Customer Consent)
    wa = client.put(
        f"{wf_base}/cases/{cid}/warranty",
        json={"decision": "NOT_ELIGIBLE", "decision_reason": "Flood damage excluded"},
        headers=h1,
    )
    assert wa.status_code == 200
    assert wa.json()["decision"] == "NOT_ELIGIBLE"

    # Stage 6: Create Estimate (Consent DRAFT -> blocks repair!)
    est = client.put(
        f"{wf_base}/cases/{cid}/estimate",
        json={
            "send_to_customer": True,
            "lines": [
                {"line_type": "PART", "inv_item_id": item_shortage.id, "description": "BLDC Motor", "qty": 1, "unit_price": 7000, "tax_pct": 18},
                {"line_type": "LABOR", "description": "Motor swap", "qty": 1, "unit_price": 1500, "tax_pct": 18},
            ],
        },
        headers=h1,
    ).json()
    assert est["consent_status"] == "SENT"

    # Stage 7: Request HO Technical Approval (separate gate!)
    ho = client.post(
        f"{wf_base}/cases/{cid}/ho-approval",
        json={
            "change_category": "ASSEMBLY_REPLACEMENT",
            "proposed_repair": "Replace traction motor assembly",
            "technical_reason": "Stator short confirmed",
            "approver_id": u2.id,
        },
        headers=h1,
    ).json()

    # Repair blocked without customer consent AND HO approval
    rep_blocked = client.put(
        f"{wf_base}/cases/{cid}/repair",
        json={"repair_type": "ASSEMBLY_REPLACEMENT", "requires_ho_approval": True, "outcome": "IN_PROGRESS"},
        headers=h1,
    )
    assert rep_blocked.status_code == 409

    # Record Customer Consent APPROVED, still blocked by HO Approval
    client.post(
        f"{wf_base}/estimates/{est['id']}/consent",
        json={"consent_status": "APPROVED", "consent_remarks": "Customer approved proforma"},
        headers=h1,
    )
    rep_blocked_ho = client.put(
        f"{wf_base}/cases/{cid}/repair",
        json={"repair_type": "ASSEMBLY_REPLACEMENT", "requires_ho_approval": True, "outcome": "IN_PROGRESS"},
        headers=h1,
    )
    assert rep_blocked_ho.status_code == 409

    # Approve HO Technical Approval
    ho_ok = client.post(
        f"{wf_base}/ho-approval/{ho['id']}/decide",
        json={"decision": "APPROVED", "comments": "Proceed with assembly replacement"},
        headers=h2,
    )
    assert ho_ok.status_code == 200
    assert ho_ok.json()["decision"] == "APPROVED"

    # Stage 8: Parts reservation (1 in stock, 1 shortage -> sourcing request + VIN reserved_qty updated)
    res_out = client.post(
        f"{wf_base}/cases/{cid}/parts/check-and-reserve",
        json={
            "items": [
                {"inv_item_id": item_in_stock.id, "store_id": store.id, "qty_required": 2},
                {"inv_item_id": item_shortage.id, "store_id": store.id, "qty_required": 1, "sourcing_type": "PRODUCTION", "create_inv_pr": True},
            ]
        },
        headers=h1,
    ).json()
    assert len(res_out["reservations"]) == 2
    assert res_out["reservations"][0]["status"] == "RESERVED"
    assert res_out["reservations"][1]["status"] == "SHORTAGE"
    assert len(res_out["sourcing_requests"]) == 1

    db.expire_all()
    bal = db.query(InvStockBalance).filter(InvStockBalance.item_id == item_in_stock.id).first()
    assert bal.reserved_qty == 2.0

    # Stage 9: Dispatch & Receive shorted motor
    disp = client.post(
        f"{wf_base}/cases/{cid}/parts/dispatch",
        json={"source_type": "PRODUCTION", "carrier_name": "BlueDart", "tracking_no": "BD-9988", "qty_dispatched": 1, "status": "DISPATCHED"},
        headers=h1,
    ).json()
    rec = client.patch(
        f"{wf_base}/cases/{cid}/parts/dispatch/{disp['id']}",
        json={"status": "RECEIVED", "qty_received": 1},
        headers=h1,
    )
    assert rec.status_code == 200
    assert rec.json()["status"] == "RECEIVED"

    # Stage 10: Simulate >48h downtime -> auto support review + joint 2-approver loaner rule
    br_db = db.get(VSBreakdownRequest, br["id"])
    br_db.downtime_started_at = datetime.now(timezone.utc) - timedelta(hours=52)
    db.commit()
    alerts = evaluate_vs_slas(db)
    db.commit()
    assert any(a.level == "DOWNTIME_48H" for a in alerts)

    # Joint loaner approval: Slot 1 by u1, same user trying Slot 2 must fail with 409!
    client.post(f"{wf_base}/cases/{cid}/downtime-support/loaner-approve", json={"slot": 1, "decision": "APPROVED"}, headers=h1)
    same_user_slot2 = client.post(f"{wf_base}/cases/{cid}/downtime-support/loaner-approve", json={"slot": 2, "decision": "APPROVED"}, headers=h1)
    assert same_user_slot2.status_code == 409
    joint_ok = client.post(f"{wf_base}/cases/{cid}/downtime-support/loaner-approve", json={"slot": 2, "decision": "APPROVED"}, headers=h2)
    assert joint_ok.status_code == 200
    assert joint_ok.json()["loaner_status"] == "APPROVED"

    # Stage 11: Repair now succeeds
    rep_ok = client.put(
        f"{wf_base}/cases/{cid}/repair",
        json={
            "repair_type": "ASSEMBLY_REPLACEMENT",
            "software_version_before": "FW-2.1",
            "software_version_after": "FW-2.4",
            "test_results": "Bench & dyno pass",
            "requires_ho_approval": True,
            "outcome": "COMPLETED",
        },
        headers=h1,
    )
    assert rep_ok.status_code == 200, rep_ok.text
    assert rep_ok.json()["outcome"] == "COMPLETED"
