from app.db.seed_rbac import seed_rbac_data
from app.models.application import Application, ApplicationStatus
from app.models.crm_tab import CrmTab
from app.models.crm_tab_field import CrmLeadCustomFieldValue
from tests.conftest import DEFAULT_PASSWORD, auth_headers, login


def test_crm_conditional_field_rules_end_to_end(seeded_client, db):
    """Verify FieldBuilder conditional rules CRUD, dynamic mandatory checks, and clearing of hidden values on save."""
    seed_rbac_data(db)

    admin_token = login(seeded_client, "admin@kim.com", DEFAULT_PASSWORD)
    admin_headers = auth_headers(admin_token)

    # Create two tabs: Finance Status and Post Disb. Documents
    tab_fin = CrmTab(name="Finance Status", code="finance_status_test", module_id="crm", display_order=1, is_active=True)
    tab_post = CrmTab(name="Post Disb. Documents", code="post_disb_test", module_id="crm", display_order=2, is_active=True)
    db.add_all([tab_fin, tab_post])
    db.flush()

    app = Application(
        app_no="APP-9201",
        customer_name="Conditional Test Customer",
        customer_phone="9876501234",
        vehicle="Test Bike",
        status=ApplicationStatus.FINANCE,
        stage_key="finance",
    )
    db.add(app)
    db.commit()

    # 1. Create parent Finance Status dropdown with Approved / Rejected
    r_parent = seeded_client.post(
        f"/api/v1/masters/tabs/{tab_fin.id}/fields",
        json={
            "name": "finance_status",
            "label": "Finance Status",
            "field_type": "dropdown",
            "options": [
                {"label": "Approved", "value": "approved"},
                {"label": "Rejected", "value": "rejected"},
            ],
            "display_order": 0,
        },
        headers=admin_headers,
    )
    assert r_parent.status_code == 201, r_parent.text
    f_status_id = r_parent.json()["id"]

    # 2. Create Finance Approved Value -> visible only when Finance Status == Approved
    r_approved = seeded_client.post(
        f"/api/v1/masters/tabs/{tab_fin.id}/fields",
        json={
            "name": "finance_approved_value",
            "label": "Finance Approved Value",
            "field_type": "numeric",
            "display_order": 1,
            "dependent_rules": {
                "enabled": True,
                "depends_on_field_id": f_status_id,
                "depends_on_field_name": "finance_status",
                "condition": "equals",
                "value": "approved",
                "action": "show",
                "rules": [
                    {
                        "depends_on_field_id": f_status_id,
                        "depends_on_field_name": "finance_status",
                        "condition": "equals",
                        "value": "approved",
                        "action": "show",
                    }
                ],
            },
        },
        headers=admin_headers,
    )
    assert r_approved.status_code == 201, r_approved.text
    f_approved_id = r_approved.json()["id"]

    # 3. Create Rejection Reason -> visible AND mandatory when Finance Status == Rejected
    r_reason = seeded_client.post(
        f"/api/v1/masters/tabs/{tab_fin.id}/fields",
        json={
            "name": "rejection_reason",
            "label": "Rejection Reason",
            "field_type": "text",
            "display_order": 2,
            "dependent_rules": {
                "enabled": True,
                "depends_on_field_id": f_status_id,
                "depends_on_field_name": "finance_status",
                "condition": "equals",
                "value": "rejected",
                "action": "show_and_require",
                "rules": [
                    {
                        "depends_on_field_id": f_status_id,
                        "depends_on_field_name": "finance_status",
                        "condition": "equals",
                        "value": "rejected",
                        "action": "show_and_require",
                    }
                ],
            },
        },
        headers=admin_headers,
    )
    assert r_reason.status_code == 201, r_reason.text
    f_reason_id = r_reason.json()["id"]

    # 4. Create Cross-Tab Field on Post Disb. Documents triggered by Finance Status == Approved
    r_cross = seeded_client.post(
        f"/api/v1/masters/tabs/{tab_post.id}/fields",
        json={
            "name": "sanction_letter_no",
            "label": "Sanction Letter No",
            "field_type": "text",
            "display_order": 0,
            "dependent_rules": {
                "enabled": True,
                "rules": [
                    {
                        "depends_on_field_id": f_status_id,
                        "depends_on_field_name": "finance_status",
                        "condition": "equals",
                        "value": "approved",
                        "action": "show_and_require",
                    }
                ],
            },
        },
        headers=admin_headers,
    )
    assert r_cross.status_code == 201, r_cross.text
    f_cross_id = r_cross.json()["id"]

    # Verify /masters/tabs/fields/all lists all fields with tab_name
    all_fields_resp = seeded_client.get("/api/v1/masters/tabs/fields/all", headers=admin_headers)
    assert all_fields_resp.status_code == 200
    assert any(item["id"] == f_cross_id and item["tab_name"] == "Post Disb. Documents" for item in all_fields_resp.json())

    # Reject self-referential dependency rule
    self_dep_resp = seeded_client.patch(
        f"/api/v1/masters/tabs/{tab_fin.id}/fields/{f_reason_id}",
        json={"dependent_rules": {"enabled": True, "depends_on_field_id": f_reason_id, "condition": "equals", "value": "x", "action": "show"}},
        headers=admin_headers,
    )
    assert self_dep_resp.status_code == 400

    # Scenario A: Select Approved & enter Finance Approved Value (Rejection Reason omitted -> OK!)
    save_ok = seeded_client.post(
        f"/api/v1/applications/{app.id}/custom-fields",
        json=[
            {"field_id": f_status_id, "value": "Approved"},
            {"field_id": f_approved_id, "value": "185000"},
            {"field_id": f_reason_id, "value": None},
        ],
        headers=admin_headers,
    )
    assert save_ok.status_code == 200, save_ok.text

    # Cross-tab field requires value when saved on its tab while Finance Status == Approved
    cross_missing = seeded_client.post(
        f"/api/v1/applications/{app.id}/custom-fields",
        json=[{"field_id": f_cross_id, "value": ""}],
        headers=admin_headers,
    )
    assert cross_missing.status_code == 422

    cross_ok = seeded_client.post(
        f"/api/v1/applications/{app.id}/custom-fields",
        json=[{"field_id": f_cross_id, "value": "SL-2026-01"}],
        headers=admin_headers,
    )
    assert cross_ok.status_code == 200

    # Scenario B: Switch to Rejected without Rejection Reason -> blocked with 422
    rej_missing = seeded_client.post(
        f"/api/v1/applications/{app.id}/custom-fields",
        json=[
            {"field_id": f_status_id, "value": "rejected"},
            {"field_id": f_approved_id, "value": "185000"},
            {"field_id": f_reason_id, "value": ""},
        ],
        headers=admin_headers,
    )
    assert rej_missing.status_code == 422
    assert "Rejection Reason" in rej_missing.json()["detail"]

    # Scenario C: Switch to Rejected WITH Rejection Reason -> succeeds AND clears hidden Finance Approved Value & Cross-Tab field!
    rej_ok = seeded_client.post(
        f"/api/v1/applications/{app.id}/custom-fields",
        json=[
            {"field_id": f_status_id, "value": "rejected"},
            {"field_id": f_approved_id, "value": "185000"},
            {"field_id": f_reason_id, "value": "Low CIBIL Score"},
        ],
        headers=admin_headers,
    )
    assert rej_ok.status_code == 200, rej_ok.text

    db.expire_all()
    vals_map = {
        v.field_id: v.value
        for v in db.query(CrmLeadCustomFieldValue).filter(CrmLeadCustomFieldValue.application_id == app.id).all()
    }
    assert vals_map[f_status_id] == "rejected"
    assert vals_map[f_reason_id] == "Low CIBIL Score"
    assert vals_map[f_approved_id] is None
    assert vals_map[f_cross_id] is None

    # Scenario D: Switch back to Approved -> clears hidden Rejection Reason on save
    back_approved = seeded_client.post(
        f"/api/v1/applications/{app.id}/custom-fields",
        json=[
            {"field_id": f_status_id, "value": "approved"},
            {"field_id": f_approved_id, "value": "200000"},
            {"field_id": f_reason_id, "value": "Low CIBIL Score"},
        ],
        headers=admin_headers,
    )
    assert back_approved.status_code == 200
    db.expire_all()
    vals_map = {
        v.field_id: v.value
        for v in db.query(CrmLeadCustomFieldValue).filter(CrmLeadCustomFieldValue.application_id == app.id).all()
    }
    assert vals_map[f_approved_id] == "200000"
    assert vals_map[f_reason_id] is None
