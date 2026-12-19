from datetime import datetime, timezone

from app.models.application import Application, ApplicationStatus
from app.models.automove_rule import StageAutomoveRule
from app.models.enums import StageModule
from app.models.notification import ActivityLog
from app.models.pipeline_stage import PipelineStage
from tests.conftest import auth_headers, login


def test_automove_rules_lead_fields_bulk_and_activity_events(seeded_client, db):
    """Verify upgraded StageAutomoveRule engine across standard fields, bulk customer_status, activity events, and guards."""
    admin_headers = auth_headers(login(seeded_client, "admin@kim.com"))

    # Ensure Lead stages exist with clear order_index
    lead_stages = [
        ("new", "New", 0),
        ("contacted", "Contacted", 1),
        ("interested", "Interested", 2),
        ("qualified", "Qualified", 3),
        ("ready_to_convert", "Ready to Convert", 4),
    ]
    for key, label, idx in lead_stages:
        if not db.query(PipelineStage).filter(PipelineStage.key == key).first():
            db.add(
                PipelineStage(
                    key=key,
                    label=label,
                    module=StageModule.LEAD,
                    status=ApplicationStatus.LEAD,
                    order_index=idx,
                    enabled=True,
                )
            )
    if not db.query(PipelineStage).filter(PipelineStage.key == "applications").first():
        db.add(
            PipelineStage(
                key="applications",
                label="Applications",
                module=StageModule.OPPORTUNITY,
                status=ApplicationStatus.APPLICATION,
                order_index=10,
                enabled=True,
            )
        )
    db.flush()

    # Rules:
    # R1: User Log Added -> Contacted
    r_log = StageAutomoveRule(
        name="Log moves New to Contacted",
        module="LEAD",
        trigger_type="activity_event",
        field_name="user_log_added",
        condition_operator="is_filled",
        target_status="LEAD",
        target_stage_key="contacted",
        is_enabled=True,
    )
    # R2: Customer Status in (warm, hot) -> Interested
    r_cs_interested = StageAutomoveRule(
        name="Warm or Hot moves to Interested",
        module="LEAD",
        trigger_type="standard_field",
        field_name="customer_status",
        condition_operator="equals",
        condition_value="warm, hot",
        target_status="LEAD",
        target_stage_key="interested",
        is_enabled=True,
    )
    # R3: Vehicle Number filled -> Qualified
    r_vehicle = StageAutomoveRule(
        name="Vehicle Number moves to Qualified",
        module="LEAD",
        trigger_type="standard_field",
        field_name="vehicle_number",
        condition_operator="is_filled",
        target_status="LEAD",
        target_stage_key="qualified",
        is_enabled=True,
    )
    # R4: Planned Activity Completed -> Ready to Convert
    r_pa_done = StageAutomoveRule(
        name="Completed Activity moves to Ready to Convert",
        module="LEAD",
        trigger_type="activity_event",
        field_name="planned_activity_completed",
        condition_operator="is_filled",
        target_status="LEAD",
        target_stage_key="ready_to_convert",
        is_enabled=True,
    )
    db.add_all([r_log, r_cs_interested, r_vehicle, r_pa_done])

    # Seed Leads + 1 Opportunity + 1 Lost Lead
    lead_1 = Application(
        app_no="APP-AM-1",
        customer_name="Automove Lead 1",
        customer_phone="9700000001",
        status=ApplicationStatus.LEAD,
        stage_key="new",
    )
    lead_2 = Application(
        app_no="APP-AM-2",
        customer_name="Automove Lead 2",
        customer_phone="9700000002",
        status=ApplicationStatus.LEAD,
        stage_key="new",
    )
    opp_1 = Application(
        app_no="APP-AM-3",
        customer_name="Automove Opp 1",
        customer_phone="9700000003",
        status=ApplicationStatus.APPLICATION,
        stage_key="applications",
        customer_status="cold",
    )
    lost_lead = Application(
        app_no="APP-AM-4",
        customer_name="Automove Lost Lead",
        customer_phone="9700000004",
        status=ApplicationStatus.REJECTED,
        stage_key="lost",
    )
    db.add_all([lead_1, lead_2, opp_1, lost_lead])
    db.commit()

    # 1. Adding a User Log on lead_1 auto-moves it from 'new' -> 'contacted'
    res_log = seeded_client.post(
        f"/api/v1/applications/{lead_1.id}/activity",
        headers=admin_headers,
        json={"message": "Spoke to customer"},
    )
    assert res_log.status_code == 201, res_log.text
    db.refresh(lead_1)
    assert lead_1.stage_key == "contacted"

    # 2. Bulk Customer Status update on lead_2 (hot) and opp_1 (hot):
    #    - lead_2 auto-moves to 'interested'
    #    - opp_1 stays in 'applications' (LEAD rule does not leak into OPPORTUNITY)
    res_bulk = seeded_client.post(
        "/api/v1/applications/bulk/customer-status",
        headers=admin_headers,
        json={"application_ids": [lead_2.id, opp_1.id, lost_lead.id], "customer_status": "hot"},
    )
    assert res_bulk.status_code == 200, res_bulk.text
    db.refresh(lead_2)
    db.refresh(opp_1)
    db.refresh(lost_lead)
    assert lead_2.stage_key == "interested"
    assert opp_1.stage_key == "applications"
    assert lost_lead.stage_key == "lost"

    # 3. Filling vehicle_number on lead_1 auto-moves 'contacted' -> 'qualified'
    res_patch = seeded_client.patch(
        f"/api/v1/applications/{lead_1.id}",
        headers=admin_headers,
        json={"vehicle_number": "KA01AB1234"},
    )
    assert res_patch.status_code == 200, res_patch.text
    db.refresh(lead_1)
    assert lead_1.stage_key == "qualified"

    # 4. Completing a Planned Activity on lead_1 auto-moves 'qualified' -> 'ready_to_convert'
    res_pa = seeded_client.post(
        f"/api/v1/applications/{lead_1.id}/planned-activities",
        headers=admin_headers,
        json={
            "activity_type_name": "Call",
            "subject": "Final qualification call",
            "due_date": datetime.now(timezone.utc).isoformat(),
        },
    )
    assert res_pa.status_code == 201, res_pa.text
    pa_id = res_pa.json()["id"]

    res_pa_done = seeded_client.patch(
        f"/api/v1/applications/{lead_1.id}/planned-activities/{pa_id}",
        headers=admin_headers,
        json={"status": "COMPLETED"},
    )
    assert res_pa_done.status_code == 200, res_pa_done.text
    db.refresh(lead_1)
    assert lead_1.stage_key == "ready_to_convert"

    # 5. Forward-only guard: updating lead_1 with customer_status='warm' does NOT downgrade from 'ready_to_convert' back to 'interested'
    res_no_back = seeded_client.patch(
        f"/api/v1/applications/{lead_1.id}",
        headers=admin_headers,
        json={"customer_status": "warm"},
    )
    assert res_no_back.status_code == 200, res_no_back.text
    db.refresh(lead_1)
    assert lead_1.stage_key == "ready_to_convert"

    # Audit log recorded Stage (Auto-Move)
    auto_logs = (
        db.query(ActivityLog)
        .filter(ActivityLog.application_id == lead_1.id, ActivityLog.field_name == "Stage (Auto-Move)")
        .all()
    )
    assert len(auto_logs) >= 3
