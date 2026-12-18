from datetime import datetime, timedelta, timezone

from app.core.security import hash_password
from app.db.seed_rbac import seed_rbac_data
from app.models.application import Application, ApplicationStatus
from app.models.finance_company import FinanceCompany
from app.models.notification import PlannedActivity
from app.models.rbac import (
    DataScopeType,
    Permission,
    PermissionStatus,
    Role,
    RoleDataScope,
    RolePermission,
    UserRole,
)
from app.models.user import User, UserRole as LegacyUserRole, UserStatus
from tests.conftest import DEFAULT_PASSWORD, auth_headers, login


def test_global_planned_activities_filtering_and_rbac(seeded_client, db):
    """Verify /api/v1/planned-activities returns only scheduled activities and enforces RBAC & financier isolation."""
    seed_rbac_data(db)

    admin_token = login(seeded_client, "admin@kim.com", DEFAULT_PASSWORD)
    admin_headers = auth_headers(admin_token)
    admin_user = db.query(User).filter(User.email == "admin@kim.com").first()
    assert admin_user is not None

    # Create two Finance Companies
    fc_hdfc = FinanceCompany(name="HDFC Bank", email="hdfc@pa.test", contact_number="9911001100")
    fc_bajaj = FinanceCompany(name="Bajaj Finserv", email="bajaj@pa.test", contact_number="9911002200")
    db.add_all([fc_hdfc, fc_bajaj])
    db.flush()

    # Create a Sales Executive user with ASSIGNED data scope on activities & leads/opportunities
    exec_role = Role(name="Test Exec", code="test_exec_pa", status=PermissionStatus.ACTIVE)
    db.add(exec_role)
    db.flush()

    for res_code in ("activities", "leads", "opportunities"):
        view_perm = (
            db.query(Permission)
            .join(Permission.resource)
            .join(Permission.action)
            .filter(Permission.resource.has(code=res_code), Permission.action.has(code="view"))
            .first()
        )
        if view_perm:
            db.add(RolePermission(role_id=exec_role.id, permission_id=view_perm.id, granted=True))
            db.add(
                RoleDataScope(
                    role_id=exec_role.id,
                    module_id=view_perm.module_id,
                    resource_id=view_perm.resource_id,
                    action_id=view_perm.action_id,
                    scope_type=DataScopeType.ASSIGNED,
                )
            )

    exec_user = User(
        email="exec.pa@kim.com",
        full_name="Exec User",
        password_hash=hash_password(DEFAULT_PASSWORD),
        role=LegacyUserRole.SALES_EXECUTIVE,
        status=UserStatus.ACTIVE,
    )
    db.add(exec_user)
    db.flush()
    db.add(UserRole(user_id=exec_user.id, role_id=exec_role.id, is_primary=True))

    # Create a Financier user with activities:view + opportunities:view
    fin_role = Role(name="Test Financier", code="test_fin_pa", status=PermissionStatus.ACTIVE)
    db.add(fin_role)
    db.flush()
    for res_code in ("activities", "opportunities"):
        view_perm = (
            db.query(Permission)
            .join(Permission.resource)
            .join(Permission.action)
            .filter(Permission.resource.has(code=res_code), Permission.action.has(code="view"))
            .first()
        )
        if view_perm:
            db.add(RolePermission(role_id=fin_role.id, permission_id=view_perm.id, granted=True))

    fin_user = User(
        email="fin.pa@kim.com",
        full_name="HDFC Financier",
        password_hash=hash_password(DEFAULT_PASSWORD),
        role=LegacyUserRole.SALES_EXECUTIVE,
        finance_company_id=fc_hdfc.id,
        status=UserStatus.ACTIVE,
    )
    db.add(fin_user)
    db.flush()
    db.add(UserRole(user_id=fin_user.id, role_id=fin_role.id, is_primary=True))

    # Seed Applications:
    # 1. Active Lead with PLANNED (overdue) + COMPLETED activities (assigned to exec_user)
    lead_active = Application(
        app_no="APP-PA-1",
        customer_name="Active Lead",
        customer_phone="9000000001",
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=exec_user.id,
    )
    # 2. Active Lead with NO planned activities (must never appear)
    lead_unscheduled = Application(
        app_no="APP-PA-2",
        customer_name="Unscheduled Lead",
        customer_phone="9000000002",
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=exec_user.id,
    )
    # 3. Active Opportunity allocated to HDFC with PLANNED (today) activity (assigned to admin_user)
    opp_hdfc = Application(
        app_no="APP-PA-3",
        customer_name="HDFC Opportunity",
        customer_phone="9000000003",
        status=ApplicationStatus.FINANCE,
        stage_key="finance",
        finance_company_id=fc_hdfc.id,
        assigned_to=admin_user.id,
    )
    # 4. Active Opportunity allocated to Bajaj with PLANNED (upcoming) activity
    opp_bajaj = Application(
        app_no="APP-PA-4",
        customer_name="Bajaj Opportunity",
        customer_phone="9000000004",
        status=ApplicationStatus.FINANCE,
        stage_key="finance",
        finance_company_id=fc_bajaj.id,
        assigned_to=admin_user.id,
    )
    # 5. Opportunity with NO planned activities (must never appear)
    opp_unscheduled = Application(
        app_no="APP-PA-5",
        customer_name="Unscheduled Opp",
        customer_phone="9000000005",
        status=ApplicationStatus.APPLICATION,
        stage_key="applications",
        assigned_to=admin_user.id,
    )
    # 6. REJECTED/lost Lead with stale PLANNED activity (must be excluded)
    lead_lost = Application(
        app_no="APP-PA-6",
        customer_name="Lost Lead",
        customer_phone="9000000006",
        status=ApplicationStatus.REJECTED,
        stage_key="lost",
        assigned_to=exec_user.id,
    )
    # 7. Archived Lead with stale PLANNED activity (must be excluded)
    lead_archived = Application(
        app_no="APP-PA-7",
        customer_name="Archived Lead",
        customer_phone="9000000007",
        status=ApplicationStatus.LEAD,
        stage_key="new",
        is_archived=True,
        assigned_to=exec_user.id,
    )
    db.add_all([lead_active, lead_unscheduled, opp_hdfc, opp_bajaj, opp_unscheduled, lead_lost, lead_archived])
    db.flush()

    now = datetime.now(timezone.utc)
    pa_lead_overdue = PlannedActivity(
        application_id=lead_active.id,
        activity_type_name="Call",
        subject="Follow up with Active Lead",
        due_date=now - timedelta(days=2),
        assigned_to=exec_user.id,
        status="PLANNED",
        created_by=admin_user.id,
    )
    pa_lead_completed = PlannedActivity(
        application_id=lead_active.id,
        activity_type_name="Email",
        subject="Completed intro email",
        due_date=now - timedelta(days=3),
        assigned_to=exec_user.id,
        status="COMPLETED",
        created_by=admin_user.id,
    )
    pa_opp_hdfc_today = PlannedActivity(
        application_id=opp_hdfc.id,
        activity_type_name="Meeting",
        subject="HDFC document verification",
        due_date=now,
        assigned_to=admin_user.id,
        status="PLANNED",
        created_by=admin_user.id,
    )
    pa_opp_bajaj_upcoming = PlannedActivity(
        application_id=opp_bajaj.id,
        activity_type_name="Call",
        subject="Bajaj sanction check",
        due_date=now + timedelta(days=3),
        assigned_to=admin_user.id,
        status="PLANNED",
        created_by=admin_user.id,
    )
    pa_lost = PlannedActivity(
        application_id=lead_lost.id,
        activity_type_name="Call",
        subject="Stale lost lead call",
        due_date=now + timedelta(days=1),
        assigned_to=exec_user.id,
        status="PLANNED",
        created_by=admin_user.id,
    )
    pa_archived = PlannedActivity(
        application_id=lead_archived.id,
        activity_type_name="Call",
        subject="Stale archived lead call",
        due_date=now + timedelta(days=1),
        assigned_to=exec_user.id,
        status="PLANNED",
        created_by=admin_user.id,
    )
    db.add_all([pa_lead_overdue, pa_lead_completed, pa_opp_hdfc_today, pa_opp_bajaj_upcoming, pa_lost, pa_archived])
    db.commit()

    # 1. Admin default view (PLANNED only): sees only the 3 active planned activities
    res = seeded_client.get("/api/v1/planned-activities", headers=admin_headers)
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["total"] == 3
    subjects = {item["subject"] for item in data["items"]}
    assert subjects == {
        "Follow up with Active Lead",
        "HDFC document verification",
        "Bajaj sanction check",
    }
    assert data["counts"] == {
        "planned": 3,
        "overdue": 1,
        "today": 1,
        "upcoming": 1,
        "completed": 1,
    }

    # 2. Module filter: LEAD vs OPPORTUNITY
    res_leads = seeded_client.get("/api/v1/planned-activities?module=LEAD", headers=admin_headers)
    assert res_leads.status_code == 200
    assert [i["subject"] for i in res_leads.json()["items"]] == ["Follow up with Active Lead"]
    assert res_leads.json()["items"][0]["module"] == "LEAD"

    res_opps = seeded_client.get("/api/v1/planned-activities?module=OPPORTUNITY", headers=admin_headers)
    assert res_opps.status_code == 200
    assert {i["subject"] for i in res_opps.json()["items"]} == {
        "HDFC document verification",
        "Bajaj sanction check",
    }

    # 3. Bucket filters: overdue, today, upcoming
    for bucket, expected_subject in [
        ("overdue", "Follow up with Active Lead"),
        ("today", "HDFC document verification"),
        ("upcoming", "Bajaj sanction check"),
    ]:
        rb = seeded_client.get(f"/api/v1/planned-activities?bucket={bucket}", headers=admin_headers)
        assert rb.status_code == 200
        assert [i["subject"] for i in rb.json()["items"]] == [expected_subject]

    # 4. Status=COMPLETED filter
    rc = seeded_client.get("/api/v1/planned-activities?status=COMPLETED", headers=admin_headers)
    assert rc.status_code == 200
    assert [i["subject"] for i in rc.json()["items"]] == ["Completed intro email"]

    # 5. Financier-scoped user sees ONLY HDFC Opportunity planned activities (excludes Leads & Bajaj)
    fin_token = login(seeded_client, "fin.pa@kim.com", DEFAULT_PASSWORD)
    fin_res = seeded_client.get("/api/v1/planned-activities", headers=auth_headers(fin_token))
    assert fin_res.status_code == 200, fin_res.text
    fin_data = fin_res.json()
    assert fin_data["total"] == 1
    assert fin_data["items"][0]["subject"] == "HDFC document verification"
    assert fin_data["items"][0]["app_no"] == "APP-PA-3"

    # 6. ASSIGNED-scoped user sees ONLY activities/records assigned to them
    exec_token = login(seeded_client, "exec.pa@kim.com", DEFAULT_PASSWORD)
    exec_res = seeded_client.get("/api/v1/planned-activities", headers=auth_headers(exec_token))
    assert exec_res.status_code == 200, exec_res.text
    exec_data = exec_res.json()
    assert exec_data["total"] == 1
    assert exec_data["items"][0]["subject"] == "Follow up with Active Lead"
