from app.db.seed_rbac import seed_rbac_data
from app.models.application import Application, ApplicationStatus
from app.models.crm_tab import CrmTab
from app.models.crm_tab_field import CrmTabField
from app.models.finance_company import FinanceCompany
from app.models.rbac import Permission, PermissionStatus, Role, RolePermission
from app.models.user import User
from tests.conftest import DEFAULT_PASSWORD, auth_headers, login


def test_user_financier_roundtrip_and_opportunity_isolation(seeded_client, db):
    """Verify User finance_company_id CRUD round-trip, bidirectional Opportunity sync, and strict Financier isolation."""
    seed_rbac_data(db)

    admin_token = login(seeded_client, "admin@kim.com", DEFAULT_PASSWORD)
    admin_headers = auth_headers(admin_token)

    # Create two Finance Companies
    fc_hdfc = FinanceCompany(name="HDFC Bank", email="hdfc@fin.test", contact_number="9900001111")
    fc_bajaj = FinanceCompany(name="Bajaj Finserv", email="bajaj@fin.test", contact_number="9900002222")
    db.add_all([fc_hdfc, fc_bajaj])

    # Create a custom Financier role with only Opportunities permissions (no Leads permissions)
    fin_role = Role(name="Partner Financier", code="partner_financier", status=PermissionStatus.ACTIVE)
    db.add(fin_role)
    db.flush()

    opp_perms = (
        db.query(Permission)
        .join(Permission.resource)
        .filter(Permission.resource.has(code="opportunities"))
        .all()
    )
    assert opp_perms
    for p in opp_perms:
        db.add(RolePermission(role_id=fin_role.id, permission_id=p.id, granted=True))

    dash_view = (
        db.query(Permission)
        .join(Permission.resource)
        .join(Permission.action)
        .filter(Permission.resource.has(code="crm_dashboard"), Permission.action.has(code="view"))
        .first()
    )
    if dash_view:
        db.add(RolePermission(role_id=fin_role.id, permission_id=dash_view.id, granted=True))

    # Create a Documents & Finance tab with a Financier dropdown field
    tab = CrmTab(name="Documents & Finance", code="documents_finance", module_id="crm", is_active=True)
    db.add(tab)
    db.flush()
    fin_field = CrmTabField(
        tab_id=tab.id,
        name="select_financier",
        label="Financier",
        field_type="dropdown",
        options=[],
        is_visible=True,
    )
    db.add(fin_field)
    db.commit()

    # 1. Admin creates Financier User for HDFC Bank via API and reads back from DB
    create_resp = seeded_client.post(
        "/api/v1/admin/users",
        json={
            "email": "hdfc.user@kim.com",
            "full_name": "HDFC Portal User",
            "password": DEFAULT_PASSWORD,
            "primary_role": fin_role.code,
            "role_ids": [fin_role.id],
            "finance_company_id": fc_hdfc.id,
            "status": "ACTIVE",
        },
        headers=admin_headers,
    )
    assert create_resp.status_code == 201, create_resp.text
    created_user = create_resp.json()
    assert created_user["finance_company_id"] == fc_hdfc.id
    assert created_user["finance_company_name"] == "HDFC Bank"

    db.expire_all()
    db_user = db.get(User, created_user["id"])
    assert db_user is not None
    assert db_user.finance_company_id == fc_hdfc.id

    # Admin also updates User (assign Bajaj then switch back to HDFC) to verify update & clear paths
    upd_resp = seeded_client.patch(
        f"/api/v1/admin/users/{created_user['id']}",
        json={"finance_company_id": fc_bajaj.id},
        headers=admin_headers,
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["finance_company_id"] == fc_bajaj.id

    clear_resp = seeded_client.patch(
        f"/api/v1/admin/users/{created_user['id']}",
        json={"finance_company_id": None},
        headers=admin_headers,
    )
    assert clear_resp.status_code == 200
    assert clear_resp.json()["finance_company_id"] is None

    # Re-assign back to HDFC Bank for isolation testing
    reassign_resp = seeded_client.patch(
        f"/api/v1/admin/users/{created_user['id']}",
        json={"finance_company_id": fc_hdfc.id},
        headers=admin_headers,
    )
    assert reassign_resp.status_code == 200
    assert reassign_resp.json()["finance_company_id"] == fc_hdfc.id

    # 2. Seed Opportunities + Lead across multiple stages and financiers
    sales_user = db.query(User).filter(User.email != "admin@kim.com").first()
    lead_rec = Application(
        app_no="APP-9001",
        customer_name="Lead Hidden",
        customer_phone="9800009001",
        vehicle="Test Auto",
        status=ApplicationStatus.LEAD,
        stage_key="new",
        finance_company_id=fc_hdfc.id,
        assigned_to=sales_user.id if sales_user else None,
    )
    opp_hdfc_app = Application(
        app_no="APP-9002",
        customer_name="HDFC Deal Early",
        customer_phone="9800009002",
        vehicle="Test Auto",
        status=ApplicationStatus.APPLICATION,
        stage_key="applications",
        finance_company_id=fc_hdfc.id,
        assigned_to=sales_user.id if sales_user else None,
    )
    opp_hdfc_sanctioned = Application(
        app_no="APP-9003",
        customer_name="HDFC Deal Sanctioned",
        customer_phone="9800009003",
        vehicle="Test Auto",
        status=ApplicationStatus.SANCTIONED,
        stage_key="sanctioned",
        finance_company_id=None,  # Will be allocated via custom field!
        assigned_to=sales_user.id if sales_user else None,
    )
    opp_bajaj = Application(
        app_no="APP-9004",
        customer_name="Bajaj Deal",
        customer_phone="9800009004",
        vehicle="Test Auto",
        status=ApplicationStatus.FINANCE,
        stage_key="finance",
        finance_company_id=fc_bajaj.id,
        assigned_to=sales_user.id if sales_user else None,
    )
    opp_unallocated = Application(
        app_no="APP-9005",
        customer_name="Unallocated Deal",
        customer_phone="9800009005",
        vehicle="Test Auto",
        status=ApplicationStatus.VERIFICATION,
        stage_key="verification",
        finance_company_id=None,
        assigned_to=sales_user.id if sales_user else None,
    )
    db.add_all([lead_rec, opp_hdfc_app, opp_hdfc_sanctioned, opp_bajaj, opp_unallocated])
    db.commit()

    # Admin allocates APP-9003 via Documents & Finance custom field -> must sync Application.finance_company_id
    cf_resp = seeded_client.post(
        f"/api/v1/applications/{opp_hdfc_sanctioned.id}/custom-fields",
        json=[{"field_id": fin_field.id, "value": "HDFC Bank"}],
        headers=admin_headers,
    )
    assert cf_resp.status_code == 200, cf_resp.text
    db.expire_all()
    assert db.get(Application, opp_hdfc_sanctioned.id).finance_company_id == fc_hdfc.id

    # Admin allocates via PATCH /applications/{id} -> must sync back to CrmLeadCustomFieldValue
    patch_resp = seeded_client.patch(
        f"/api/v1/applications/{opp_hdfc_app.id}",
        json={"finance_company_id": fc_hdfc.id},
        headers=admin_headers,
    )
    assert patch_resp.status_code == 200, patch_resp.text
    cf_vals_resp = seeded_client.get(
        f"/api/v1/applications/{opp_hdfc_app.id}/custom-fields",
        headers=admin_headers,
    )
    assert cf_vals_resp.status_code == 200
    assert any(v["field_id"] == fin_field.id and v["value"] == "HDFC Bank" for v in cf_vals_resp.json())

    # 3. Login as HDFC Portal User and verify auth + strict Opportunity isolation
    hdfc_login_resp = seeded_client.post(
        "/api/v1/auth/login",
        json={"email": "hdfc.user@kim.com", "password": DEFAULT_PASSWORD},
    )
    assert hdfc_login_resp.status_code == 200
    login_data = hdfc_login_resp.json()
    assert login_data["user"]["finance_company_id"] == fc_hdfc.id
    assert login_data["user"]["finance_company_name"] == "HDFC Bank"
    hdfc_headers = auth_headers(login_data["access_token"])

    # List Opportunities -> ONLY HDFC Bank active Opportunities across all stages (9002 & 9003)
    opps_list = seeded_client.get(
        "/api/v1/applications?module=OPPORTUNITY&page=1&page_size=50",
        headers=hdfc_headers,
    )
    assert opps_list.status_code == 200, opps_list.text
    returned_nos = {item["app_no"] for item in opps_list.json()["items"]}
    assert returned_nos == {"APP-9002", "APP-9003"}

    # Matching IDs check -> ONLY HDFC Opportunities
    match_resp = seeded_client.get(
        "/api/v1/applications/matching-ids?module=OPPORTUNITY",
        headers=hdfc_headers,
    )
    assert match_resp.status_code == 200
    assert set(match_resp.json()["ids"]) == {opp_hdfc_app.id, opp_hdfc_sanctioned.id}

    # Export check -> Filters out Lead, Bajaj, and Unallocated even if IDs are requested directly
    export_resp = seeded_client.post(
        "/api/v1/applications/export",
        json={
            "application_ids": [
                lead_rec.id,
                opp_hdfc_app.id,
                opp_hdfc_sanctioned.id,
                opp_bajaj.id,
                opp_unallocated.id,
            ]
        },
        headers=hdfc_headers,
    )
    assert export_resp.status_code == 200
    assert {item["app_no"] for item in export_resp.json()} == {"APP-9002", "APP-9003"}

    # Object-level direct access checks
    assert seeded_client.get(f"/api/v1/applications/{opp_hdfc_app.id}", headers=hdfc_headers).status_code == 200
    assert seeded_client.get(f"/api/v1/applications/{opp_hdfc_sanctioned.id}", headers=hdfc_headers).status_code == 200
    assert seeded_client.get(f"/api/v1/applications/{opp_bajaj.id}", headers=hdfc_headers).status_code == 403
    assert seeded_client.get(f"/api/v1/applications/{opp_unallocated.id}", headers=hdfc_headers).status_code == 403
    assert seeded_client.get(f"/api/v1/applications/{lead_rec.id}", headers=hdfc_headers).status_code == 403

    # Financier user CAN edit notes on their Opportunity (using opportunities:edit),
    # but CANNOT reassign finance_company_id to Bajaj!
    ok_edit = seeded_client.patch(
        f"/api/v1/applications/{opp_hdfc_app.id}",
        json={"notes": "HDFC reviewed docs"},
        headers=hdfc_headers,
    )
    assert ok_edit.status_code == 200, ok_edit.text
    assert ok_edit.json()["notes"] == "HDFC reviewed docs"

    forbidden_reassign = seeded_client.patch(
        f"/api/v1/applications/{opp_hdfc_app.id}",
        json={"finance_company_id": fc_bajaj.id},
        headers=hdfc_headers,
    )
    assert forbidden_reassign.status_code == 403

    forbidden_cf_reassign = seeded_client.post(
        f"/api/v1/applications/{opp_hdfc_app.id}/custom-fields",
        json=[{"field_id": fin_field.id, "value": "Bajaj Finserv"}],
        headers=hdfc_headers,
    )
    assert forbidden_cf_reassign.status_code == 403

    # Dashboard check -> scoped to HDFC Bank only
    dash_resp = seeded_client.get("/api/v1/dashboard", headers=hdfc_headers)
    assert dash_resp.status_code == 200, dash_resp.text
    dash_data = dash_resp.json()
    assert dash_data["kpis"]["total_applications"]["value"] == 2
    assert {fc["name"] for fc in dash_data["finance_companies"]} == {"HDFC Bank"}
