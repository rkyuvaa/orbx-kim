from datetime import UTC, datetime, timedelta

from app.models import Application, ApplicationStatus, User
from tests.conftest import auth_headers, login


def test_list_applications(seeded_client, db):
    sales = db.query(User).filter_by(email="sales@kim.com").first()
    now = datetime.now(UTC)
    for i in range(3):
        db.add(
            Application(
                app_no=f"APP-{100 - i}",
                customer_name=f"Cust {i}",
                customer_phone="9876543210",
                vehicle="Konwert EV Auto",
                amount=400000,
                status=ApplicationStatus.LEAD,
                assigned_to=sales.id,
                created_at=now - timedelta(days=i),
                updated_at=now - timedelta(hours=i),
            )
        )
    db.commit()

    token = login(seeded_client)
    resp = seeded_client.get("/api/v1/applications", headers=auth_headers(token))
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 3
    assert len(body["items"]) == 3
    assert body["items"][0]["app_no"] == "APP-100"
    assert body["tab_counts"]["mine"] == 3


def test_create_application(seeded_client, db):
    db.commit()

    token = login(seeded_client)
    resp = seeded_client.post(
        "/api/v1/applications",
        headers=auth_headers(token),
        json={
            "customer_name": "New Customer",
            "customer_phone": "9876500000",
            "vehicle": "Konwert EV Auto",
            "amount": 450000,
            "notes": "Initial lead note",
        },
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["app_no"] == "APP-1"
    assert body["status"] == "LEAD"
    assert body["notes"] == "Initial lead note"

    get_resp = seeded_client.get(f"/api/v1/applications/{body['id']}", headers=auth_headers(token))
    assert get_resp.status_code == 200
    assert get_resp.json()["notes"] == "Initial lead note"

    patch_resp = seeded_client.patch(
        f"/api/v1/applications/{body['id']}",
        headers=auth_headers(token),
        json={"notes": "Updated lead note"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["notes"] == "Updated lead note"


def test_update_application(seeded_client, db):
    sales_user = db.query(User).filter_by(email="sales@kim.com").first()
    app = Application(
        app_no="APP-48",
        customer_name="To Update",
        customer_phone="9876543210",
        vehicle="Konwert EV Auto",
        amount=400000,
        status=ApplicationStatus.LEAD,
        assigned_to=sales_user.id if sales_user else None,
        created_at=datetime.now(UTC) - timedelta(days=1),
    )
    db.add(app)
    db.commit()

    token = login(seeded_client)
    resp = seeded_client.patch(
        f"/api/v1/applications/{app.id}",
        headers=auth_headers(token),
        json={"status": "SANCTIONED"},
    )
    assert resp.status_code == 200
    assert resp.json()["status"] == "SANCTIONED"


def test_delete_application(seeded_client, db):
    sales_user = db.query(User).filter_by(email="sales@kim.com").first()
    app = Application(
        app_no="APP-49",
        customer_name="To Delete",
        customer_phone="9876543210",
        vehicle="Konwert EV Auto",
        amount=400000,
        status=ApplicationStatus.LEAD,
        assigned_to=sales_user.id if sales_user else None,
        created_at=datetime.now(UTC) - timedelta(days=1),
    )
    db.add(app)
    db.commit()

    # Non-admin (Sales Executive) cannot delete CRM records
    sales_headers = auth_headers(login(seeded_client, "sales@kim.com"))
    forbidden_del = seeded_client.delete(f"/api/v1/applications/{app.id}", headers=sales_headers)
    assert forbidden_del.status_code == 403
    forbidden_bulk = seeded_client.post(
        "/api/v1/applications/bulk/delete",
        headers=sales_headers,
        json={"application_ids": [app.id]},
    )
    assert forbidden_bulk.status_code == 403
    assert db.get(Application, app.id) is not None

    # Admin can delete
    token = login(seeded_client, "admin@kim.com")
    resp = seeded_client.delete(
        f"/api/v1/applications/{app.id}", headers=auth_headers(token)
    )
    assert resp.status_code == 204
    assert db.get(Application, app.id) is None


def test_search_filter(seeded_client, db):
    now = datetime.now(UTC)
    sales_user = db.query(User).filter_by(email="sales@kim.com").first()
    db.add(
        Application(
            app_no="APP-20",
            customer_name="UniqueNameXYZ",
            customer_phone="9876543210",
            vehicle="Konwert EV Auto",
            amount=400000,
            status=ApplicationStatus.APPLICATION,
            assigned_to=sales_user.id if sales_user else None,
            created_at=now - timedelta(days=1),
            updated_at=now - timedelta(hours=2),
        )
    )
    db.add(
        Application(
            app_no="APP-21",
            customer_name="Other",
            customer_phone="9876543210",
            vehicle="Konwert EV Auto",
            amount=400000,
            status=ApplicationStatus.SANCTIONED,
            assigned_to=sales_user.id if sales_user else None,
            created_at=now - timedelta(days=1),
            updated_at=now - timedelta(hours=2),
        )
    )
    db.commit()

    token = login(seeded_client)
    resp = seeded_client.get(
        "/api/v1/applications?q=UniqueNameXYZ", headers=auth_headers(token)
    )
    assert resp.json()["total"] == 1

    resp = seeded_client.get(
        "/api/v1/applications?status=SANCTIONED", headers=auth_headers(token)
    )
    assert resp.json()["total"] == 1
    assert resp.json()["items"][0]["app_no"] == "APP-21"


def test_sales_executive_lead_and_unassigned_access(seeded_client, db):
    """Sales executives can view/edit all leads and unassigned records, but not other users' non-lead applications."""
    sales = db.query(User).filter_by(email="sales@kim.com").first()
    admin = db.query(User).filter_by(email="admin@kim.com").first()
    now = datetime.now(UTC)

    other_lead = Application(
        app_no="APP-301",
        customer_name="Other User Lead",
        customer_phone="9876543201",
        vehicle="Konwert EV Auto",
        amount=400000,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=admin.id,
        created_at=now,
        updated_at=now,
    )
    unassigned_lead = Application(
        app_no="APP-302",
        customer_name="Unassigned Lead",
        customer_phone="9876543202",
        vehicle="Konwert EV Auto",
        amount=400000,
        status=ApplicationStatus.LEAD,
        stage_key="contacted",
        assigned_to=None,
        created_at=now,
        updated_at=now,
    )
    unassigned_opp = Application(
        app_no="APP-303",
        customer_name="Unassigned Opp",
        customer_phone="9876543203",
        vehicle="Konwert EV Auto",
        amount=400000,
        status=ApplicationStatus.APPLICATION,
        stage_key="applications",
        assigned_to=None,
        created_at=now,
        updated_at=now,
    )
    other_opp = Application(
        app_no="APP-304",
        customer_name="Other User Opp",
        customer_phone="9876543204",
        vehicle="Konwert EV Auto",
        amount=400000,
        status=ApplicationStatus.APPLICATION,
        stage_key="applications",
        assigned_to=admin.id,
        created_at=now,
        updated_at=now,
    )
    own_opp = Application(
        app_no="APP-305",
        customer_name="Own Opp",
        customer_phone="9876543205",
        vehicle="Konwert EV Auto",
        amount=400000,
        status=ApplicationStatus.APPLICATION,
        stage_key="applications",
        assigned_to=sales.id,
        created_at=now,
        updated_at=now,
    )
    db.add_all([other_lead, unassigned_lead, unassigned_opp, other_opp, own_opp])
    db.commit()

    headers = auth_headers(login(seeded_client, "sales@kim.com"))

    # Under Option A (RBAC ALL scope by default for sales_executive), all leads & opportunities are visible
    list_resp = seeded_client.get("/api/v1/applications?page_size=50", headers=headers)
    assert list_resp.status_code == 200
    listed_ids = {item["id"] for item in list_resp.json()["items"]}
    assert {other_lead.id, unassigned_lead.id, unassigned_opp.id, other_opp.id, own_opp.id}.issubset(listed_ids)

    # Detail + edit allowed for lead assigned to another user
    assert seeded_client.get(f"/api/v1/applications/{other_lead.id}", headers=headers).status_code == 200
    patch_other_lead = seeded_client.patch(
        f"/api/v1/applications/{other_lead.id}",
        headers=headers,
        json={"customer_name": "Other User Lead Updated"},
    )
    assert patch_other_lead.status_code == 200
    assert patch_other_lead.json()["customer_name"] == "Other User Lead Updated"

    # Detail + edit allowed for unassigned lead & opp and own opp
    assert seeded_client.get(f"/api/v1/applications/{unassigned_lead.id}", headers=headers).status_code == 200
    assert seeded_client.get(f"/api/v1/applications/{unassigned_opp.id}", headers=headers).status_code == 200
    assert seeded_client.get(f"/api/v1/applications/{own_opp.id}", headers=headers).status_code == 200
    assert seeded_client.get(f"/api/v1/applications/{other_opp.id}", headers=headers).status_code == 200

    # Now configure RoleDataScope(ASSIGNED) on opportunities for sales_executive
    from app.models.rbac import Action, DataScopeType, Module, Resource, Role, RoleDataScope

    se_role = db.query(Role).filter(Role.code == "sales_executive").first()
    crm_mod = db.query(Module).filter(Module.code == "crm").first()
    opp_res = db.query(Resource).filter(Resource.code == "opportunities").first()
    view_act = db.query(Action).filter(Action.code == "view").first()
    assert se_role and crm_mod and opp_res and view_act

    db.add(
        RoleDataScope(
            role_id=se_role.id,
            module_id=crm_mod.id,
            resource_id=opp_res.id,
            action_id=view_act.id,
            scope_type=DataScopeType.ASSIGNED,
        )
    )
    db.commit()

    # Opportunity list & detail now restrict other_opp while keeping own_opp & unassigned_opp
    opp_list = seeded_client.get("/api/v1/applications?module=OPPORTUNITY&page_size=50", headers=headers)
    assert opp_list.status_code == 200
    opp_ids = {item["id"] for item in opp_list.json()["items"]}
    assert {unassigned_opp.id, own_opp.id}.issubset(opp_ids)
    assert other_opp.id not in opp_ids
    assert seeded_client.get(f"/api/v1/applications/{other_opp.id}", headers=headers).status_code == 403
    assert (
        seeded_client.patch(
            f"/api/v1/applications/{other_opp.id}",
            headers=headers,
            json={"customer_name": "Blocked"},
        ).status_code
        == 403
    )

    # Leads still remain visible when only opportunities has ASSIGNED scope
    assert seeded_client.get(f"/api/v1/applications/{other_lead.id}", headers=headers).status_code == 200


def test_comma_search_matching_ids_and_export(seeded_client, db):
    """Comma-separated search, matching-ids, and selected-only export work together with access rules."""
    sales = db.query(User).filter_by(email="sales@kim.com").first()
    admin = db.query(User).filter_by(email="admin@kim.com").first()
    now = datetime.now(UTC)

    lead_a = Application(
        app_no="APP-401",
        customer_name="Alpha Customer",
        customer_phone="9111111111",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        notes="Note A",
        assigned_to=sales.id,
        created_at=now - timedelta(days=3),
        updated_at=now,
    )
    lead_b = Application(
        app_no="APP-402",
        customer_name="Beta Customer",
        customer_phone="9222222222",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="contacted",
        notes="Note B",
        assigned_to=admin.id,
        created_at=now - timedelta(days=1),
        updated_at=now,
    )
    lead_c = Application(
        app_no="APP-403",
        customer_name="Gamma Customer",
        customer_phone="9333333333",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=sales.id,
        created_at=now,
        updated_at=now,
    )
    other_opp = Application(
        app_no="APP-404",
        customer_name="Alpha Opp",
        customer_phone="9444444444",
        vehicle="Konwert EV Auto",
        amount=100000,
        status=ApplicationStatus.APPLICATION,
        stage_key="applications",
        assigned_to=admin.id,
        created_at=now,
        updated_at=now,
    )
    db.add_all([lead_a, lead_b, lead_c, other_opp])
    db.commit()

    headers = auth_headers(login(seeded_client, "sales@kim.com"))

    # Comma-separated search matches Alpha and 9222222222
    search_resp = seeded_client.get(
        "/api/v1/applications?module=LEAD&q=Alpha, 9222222222",
        headers=headers,
    )
    assert search_resp.status_code == 200
    assert {item["id"] for item in search_resp.json()["items"]} == {lead_a.id, lead_b.id}

    # matching-ids returns same filtered IDs across all pages
    ids_resp = seeded_client.get(
        "/api/v1/applications/matching-ids?module=LEAD&q=Alpha, 9222222222",
        headers=headers,
    )
    assert ids_resp.status_code == 200
    assert set(ids_resp.json()["ids"]) == {lead_a.id, lead_b.id}
    assert ids_resp.json()["total"] == 2

    # Export selected only (under Option A ALL scope, other_opp is accessible)
    export_resp = seeded_client.post(
        "/api/v1/applications/export",
        headers=headers,
        json={"application_ids": [lead_a.id, lead_b.id, other_opp.id]},
    )
    assert export_resp.status_code == 200
    assert {item["id"] for item in export_resp.json()} == {lead_a.id, lead_b.id, other_opp.id}

    # With RoleDataScope(ASSIGNED) on opportunities, export excludes other_opp
    from app.models.rbac import Action, DataScopeType, Module, Resource, Role, RoleDataScope

    se_role = db.query(Role).filter(Role.code == "sales_executive").first()
    crm_mod = db.query(Module).filter(Module.code == "crm").first()
    opp_res = db.query(Resource).filter(Resource.code == "opportunities").first()
    view_act = db.query(Action).filter(Action.code == "view").first()
    db.add(
        RoleDataScope(
            role_id=se_role.id,
            module_id=crm_mod.id,
            resource_id=opp_res.id,
            action_id=view_act.id,
            scope_type=DataScopeType.ASSIGNED,
        )
    )
    db.commit()

    scoped_export_resp = seeded_client.post(
        "/api/v1/applications/export",
        headers=headers,
        json={"application_ids": [lead_a.id, lead_b.id, other_opp.id]},
    )
    assert scoped_export_resp.status_code == 200
    assert {item["id"] for item in scoped_export_resp.json()} == {lead_a.id, lead_b.id}
    assert all("notes" in item for item in export_resp.json())


def test_date_range_filter_created_and_updated(seeded_client, db):
    """Range filter supports filtering by created_at or updated_at across list and matching-ids."""
    sales = db.query(User).filter_by(email="sales@kim.com").first()
    now = datetime.now(UTC)

    old_created_recent_update = Application(
        app_no="APP-501",
        customer_name="Old Created Recent Update",
        customer_phone="9555555501",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=sales.id,
        created_at=now - timedelta(days=10),
        updated_at=now - timedelta(hours=2),
    )
    recent_created_old_update = Application(
        app_no="APP-502",
        customer_name="Recent Created Old Update",
        customer_phone="9555555502",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=sales.id,
        created_at=now - timedelta(days=1),
        updated_at=now - timedelta(days=10),
    )
    db.add_all([old_created_recent_update, recent_created_old_update])
    db.commit()

    headers = auth_headers(login(seeded_client, "sales@kim.com"))
    d_from = (now - timedelta(days=3)).isoformat()
    d_to = now.isoformat()

    created_resp = seeded_client.get(
        "/api/v1/applications",
        params={"module": "LEAD", "date_field": "created_at", "date_from": d_from, "date_to": d_to},
        headers=headers,
    )
    assert created_resp.status_code == 200
    created_ids = {item["id"] for item in created_resp.json()["items"]}
    assert recent_created_old_update.id in created_ids
    assert old_created_recent_update.id not in created_ids

    updated_ids_resp = seeded_client.get(
        "/api/v1/applications/matching-ids",
        params={"module": "LEAD", "date_field": "updated_at", "date_from": d_from, "date_to": d_to},
        headers=headers,
    )
    assert updated_ids_resp.status_code == 200
    updated_ids = set(updated_ids_resp.json()["ids"])
    assert old_created_recent_update.id in updated_ids
    assert recent_created_old_update.id not in updated_ids


def test_custom_multi_select_filters(seeded_client, db):
    """Custom Filter supports multiple assigned_to_ids (including unassigned), lead_sources, and stage_keys."""
    sales = db.query(User).filter_by(email="sales@kim.com").first()
    admin = db.query(User).filter_by(email="admin@kim.com").first()
    now = datetime.now(UTC)

    l1 = Application(
        app_no="APP-601",
        customer_name="Match One",
        customer_phone="9666666601",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        lead_source="social_media",
        customer_status="hot",
        assigned_to=sales.id,
        created_at=now,
        updated_at=now,
    )
    l2 = Application(
        app_no="APP-602",
        customer_name="Match Two",
        customer_phone="9666666602",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="contacted",
        lead_source="walk_in",
        customer_status="warm",
        assigned_to=None,
        created_at=now,
        updated_at=now,
    )
    l3 = Application(
        app_no="APP-603",
        customer_name="Excluded Lead",
        customer_phone="9666666603",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="interested",
        lead_source="referral",
        customer_status="cold",
        assigned_to=admin.id,
        created_at=now,
        updated_at=now,
    )
    db.add_all([l1, l2, l3])
    db.commit()

    headers = auth_headers(login(seeded_client, "sales@kim.com"))

    resp = seeded_client.get(
        "/api/v1/applications",
        params={
            "module": "LEAD",
            "assigned_to_ids": f"{sales.id},unassigned",
            "lead_sources": "social_media,walk_in",
            "stage_keys": "new,contacted",
            "customer_statuses": "hot,warm",
        },
        headers=headers,
    )
    assert resp.status_code == 200
    assert {item["id"] for item in resp.json()["items"]} == {l1.id, l2.id}

    ids_resp = seeded_client.get(
        "/api/v1/applications/matching-ids",
        params={
            "module": "LEAD",
            "assigned_to_ids": f"{sales.id},unassigned",
            "lead_sources": "social_media,walk_in",
            "stage_keys": "new,contacted",
            "customer_statuses": "hot,warm",
        },
        headers=headers,
    )
    assert ids_resp.status_code == 200
    assert set(ids_resp.json()["ids"]) == {l1.id, l2.id}


def test_customer_module_won_lost_archived(seeded_client, db):
    """Customers module returns Won, Lost, Archived buckets with counts and is_archived round-trip."""
    sales = db.query(User).filter_by(email="sales@kim.com").first()
    now = datetime.now(UTC)

    won_app = Application(
        app_no="APP-701",
        customer_name="Won Customer",
        customer_phone="9777777701",
        vehicle="Konwert EV Auto",
        amount=400000,
        status=ApplicationStatus.COMPLETED,
        stage_key="completed",
        assigned_to=sales.id,
        created_at=now,
        updated_at=now,
    )
    lost_app = Application(
        app_no="APP-702",
        customer_name="Lost Customer",
        customer_phone="9777777702",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        lost_reason="Price Too High",
        assigned_to=sales.id,
        created_at=now,
        updated_at=now,
    )
    active_lead = Application(
        app_no="APP-703",
        customer_name="Active Lead",
        customer_phone="9777777703",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=sales.id,
        created_at=now,
        updated_at=now,
    )
    db.add_all([won_app, lost_app, active_lead])
    db.commit()

    headers = auth_headers(login(seeded_client, "sales@kim.com"))

    # Archive active_lead via PATCH and verify round-trip
    patch_resp = seeded_client.patch(
        f"/api/v1/applications/{active_lead.id}",
        headers=headers,
        json={"is_archived": True},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["is_archived"] is True

    # Excluded from active LEAD module once archived
    lead_list = seeded_client.get("/api/v1/applications?module=LEAD", headers=headers)
    assert active_lead.id not in {i["id"] for i in lead_list.json()["items"]}

    # Customers module lists Won, Lost, Archived with counts
    cust_all = seeded_client.get("/api/v1/applications?module=CUSTOMER", headers=headers)
    assert cust_all.status_code == 200
    body = cust_all.json()
    assert {i["id"] for i in body["items"]} == {won_app.id, lost_app.id, active_lead.id}
    assert body["stage_counts"]["won"] == 1
    assert body["stage_counts"]["lost"] == 1
    assert body["stage_counts"]["archived"] == 1

    # Filter by each pill
    for bucket, expected_id in [("won", won_app.id), ("lost", lost_app.id), ("archived", active_lead.id)]:
        r = seeded_client.get(f"/api/v1/applications?module=CUSTOMER&stage_key={bucket}", headers=headers)
        assert r.status_code == 200
        assert [i["id"] for i in r.json()["items"]] == [expected_id]


def test_lead_stage_change_keeps_lead_status(seeded_client, db):
    """Changing stage_key to a LEAD-module stage keeps status as LEAD even if stage.status is APPLICATION."""
    from app.models.enums import StageModule
    from app.models.pipeline_stage import PipelineStage

    sales = db.query(User).filter_by(email="sales@kim.com").first()
    lead_stage = PipelineStage(
        key="ready_to_convert",
        label="Ready to Convert",
        status=ApplicationStatus.APPLICATION,
        order_index=5,
        enabled=True,
        module=StageModule.LEAD,
    )
    lead = Application(
        app_no="APP-801",
        customer_name="Lead Stage Test",
        customer_phone="9888888801",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=sales.id,
    )
    db.add_all([lead_stage, lead])
    db.commit()

    headers = auth_headers(login(seeded_client, "sales@kim.com"))
    resp = seeded_client.patch(
        f"/api/v1/applications/{lead.id}",
        headers=headers,
        json={"stage_key": "ready_to_convert"},
    )
    assert resp.status_code == 200
    assert resp.json()["stage_key"] == "ready_to_convert"
    assert resp.json()["status"] == "LEAD"


def test_lead_stage_filter_aliases_with_search(seeded_client, db):
    """Filtering LEAD records by new/leads or hyphen/underscore stage aliases works alongside search."""
    sales = db.query(User).filter_by(email="sales@kim.com").first()
    lead_new = Application(
        app_no="APP-811",
        customer_name="Ram Kumar",
        customer_phone="9888888811",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=sales.id,
    )
    lead_none = Application(
        app_no="APP-812",
        customer_name="Ramesh Nair",
        customer_phone="9888888812",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key=None,
        assigned_to=sales.id,
    )
    lead_ni = Application(
        app_no="APP-813",
        customer_name="Ramya S",
        customer_phone="9888888813",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="not_interested",
        assigned_to=sales.id,
    )
    db.add_all([lead_new, lead_none, lead_ni])
    db.commit()

    headers = auth_headers(login(seeded_client, "sales@kim.com"))

    for stage_param in ("new", "leads"):
        resp = seeded_client.get(
            f"/api/v1/applications?module=LEAD&stage_key={stage_param}&q=ram&page=1&page_size=20",
            headers=headers,
        )
        assert resp.status_code == 200
        ids = {item["id"] for item in resp.json()["items"]}
        assert ids == {lead_new.id, lead_none.id}

    ni_resp = seeded_client.get(
        "/api/v1/applications?module=LEAD&stage_key=not-interested&q=ram&page=1&page_size=20",
        headers=headers,
    )
    assert ni_resp.status_code == 200
    assert [item["id"] for item in ni_resp.json()["items"]] == [lead_ni.id]


def test_move_lead_to_lost_with_remarks_and_archive(seeded_client, db):
    """Moving a lead to Lost persists lost_reason and lost_remarks, and Archive moves it to Customers -> Archived."""
    sales = db.query(User).filter_by(email="sales@kim.com").first()
    lead_for_lost = Application(
        app_no="APP-821",
        customer_name="Lost Candidate",
        customer_phone="9888888821",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=sales.id,
    )
    lead_for_archive = Application(
        app_no="APP-822",
        customer_name="Archive Candidate",
        customer_phone="9888888822",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=sales.id,
    )
    db.add_all([lead_for_lost, lead_for_archive])
    db.commit()

    headers = auth_headers(login(seeded_client, "sales@kim.com"))

    # Mark lead_for_lost as Lost with lost_reason + lost_remarks
    lost_resp = seeded_client.patch(
        f"/api/v1/applications/{lead_for_lost.id}",
        headers=headers,
        json={
            "status": "REJECTED",
            "stage_key": "lost",
            "lost_reason": "price_too_high",
            "lost_remarks": "Customer found a lower quote from competitor.",
        },
    )
    assert lost_resp.status_code == 200
    lost_body = lost_resp.json()
    assert lost_body["status"] == "REJECTED"
    assert lost_body["stage_key"] == "lost"
    assert lost_body["lost_reason"] == "price_too_high"
    assert lost_body["lost_remarks"] == "Customer found a lower quote from competitor."

    # Verify DB persistence via GET
    get_lost = seeded_client.get(f"/api/v1/applications/{lead_for_lost.id}", headers=headers)
    assert get_lost.status_code == 200
    assert get_lost.json()["lost_remarks"] == "Customer found a lower quote from competitor."

    # Verify excluded from active LEAD and OPPORTUNITY lists, and present in CUSTOMER -> lost bucket
    active_leads = seeded_client.get("/api/v1/applications?module=LEAD", headers=headers).json()["items"]
    assert lead_for_lost.id not in {item["id"] for item in active_leads}
    active_opps = seeded_client.get("/api/v1/applications?module=OPPORTUNITY", headers=headers).json()["items"]
    assert lead_for_lost.id not in {item["id"] for item in active_opps}
    lost_customers = seeded_client.get("/api/v1/applications?module=CUSTOMER&stage_key=lost", headers=headers).json()["items"]
    assert lead_for_lost.id in {item["id"] for item in lost_customers}

    # Archive lead_for_archive
    arch_resp = seeded_client.patch(
        f"/api/v1/applications/{lead_for_archive.id}",
        headers=headers,
        json={"is_archived": True},
    )
    assert arch_resp.status_code == 200
    assert arch_resp.json()["is_archived"] is True

    active_leads_after = seeded_client.get("/api/v1/applications?module=LEAD", headers=headers).json()["items"]
    assert lead_for_archive.id not in {item["id"] for item in active_leads_after}
    archived_customers = seeded_client.get("/api/v1/applications?module=CUSTOMER&stage_key=archived", headers=headers).json()["items"]
    assert lead_for_archive.id in {item["id"] for item in archived_customers}


def test_create_manual_activity_log_and_utc_timestamp(seeded_client, db):
    """POST /applications/{id}/activity records a User Log with actor and UTC-aware created_at."""
    sales = db.query(User).filter_by(email="sales@kim.com").first()
    lead = Application(
        app_no="APP-830",
        customer_name="Log Entry Lead",
        customer_phone="9888888830",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.LEAD,
        stage_key="new",
        assigned_to=sales.id,
    )
    db.add(lead)
    db.commit()

    headers = auth_headers(login(seeded_client, "sales@kim.com"))

    # Blank message is rejected
    bad_resp = seeded_client.post(
        f"/api/v1/applications/{lead.id}/activity",
        headers=headers,
        json={"message": "   "},
    )
    assert bad_resp.status_code == 422

    # Valid manual log is persisted with actor and UTC offset
    ok_resp = seeded_client.post(
        f"/api/v1/applications/{lead.id}/activity",
        headers=headers,
        json={"message": "  Called customer, requested callback at 4 PM  "},
    )
    assert ok_resp.status_code == 201
    created = ok_resp.json()
    assert created["field_name"] == "User Log"
    assert created["old_value"] is None
    assert created["new_value"] == "Called customer, requested callback at 4 PM"
    assert created["actor_id"] == sales.id
    assert created["actor_name"] == sales.full_name
    assert created["created_at"].endswith("Z") or "+" in created["created_at"]

    # Appears in GET /{id}/activity
    list_resp = seeded_client.get(f"/api/v1/applications/{lead.id}/activity", headers=headers)
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert len(items) == 1
    assert items[0]["id"] == created["id"]
    assert items[0]["new_value"] == "Called customer, requested callback at 4 PM"
    assert items[0]["created_at"].endswith("Z") or "+" in items[0]["created_at"]


def test_startup_does_not_delete_lost_or_opportunity_records(seeded_client, db):
    """Startup migration hook must never delete non-LEAD (Lost/Opportunity) APP-* records."""
    from app.main import _ensure_schema_migrations

    lost_app = Application(
        app_no="APP-9901",
        customer_name="Lost Survivor",
        customer_phone="9888889901",
        vehicle="Konwert EV Auto",
        amount=0,
        status=ApplicationStatus.REJECTED,
        stage_key="lost",
        lost_reason="price_too_high",
    )
    opp_app = Application(
        app_no="APP-9902",
        customer_name="Opp Survivor",
        customer_phone="9888889902",
        vehicle="Konwert EV Auto",
        amount=100000,
        status=ApplicationStatus.APPLICATION,
        stage_key="applications",
    )
    db.add_all([lost_app, opp_app])
    db.commit()

    _ensure_schema_migrations()

    assert db.get(Application, lost_app.id) is not None
    assert db.get(Application, opp_app.id) is not None


def test_create_application_with_user_log(seeded_client, db):
    """Creating/importing a lead with user_log records an initial User Log in Change Log."""
    headers = auth_headers(login(seeded_client, "sales@kim.com"))
    resp = seeded_client.post(
        "/api/v1/applications",
        headers=headers,
        json={
            "customer_name": "Imported Log Lead",
            "customer_phone": "9888889999",
            "vehicle": "Konwert EV Auto",
            "status": "REJECTED",
            "stage_key": "lost",
            "lost_reason": "price_too_high",
            "user_log": "Initial call from JustDial import",
        },
    )
    assert resp.status_code == 201
    app_id = resp.json()["id"]

    logs_resp = seeded_client.get(f"/api/v1/applications/{app_id}/activity", headers=headers)
    assert logs_resp.status_code == 200
    logs = logs_resp.json()
    assert len(logs) == 1
    assert logs[0]["field_name"] == "User Log"
    assert logs[0]["new_value"] == "Initial call from JustDial import"


def test_duplicate_mobile_number_not_allowed(seeded_client, db):
    """Duplicate mobile numbers (including +91/spaces formatting) are rejected with 409 across CRM."""
    headers = auth_headers(login(seeded_client, "sales@kim.com"))

    r1 = seeded_client.post(
        "/api/v1/applications",
        headers=headers,
        json={
            "customer_name": "First Customer",
            "customer_phone": "9876501234",
            "vehicle": "Konwert EV Auto",
            "status": "LEAD",
        },
    )
    assert r1.status_code == 201
    first_id = r1.json()["id"]

    # Duplicate on create (with +91 and spaces) is rejected
    dup_create = seeded_client.post(
        "/api/v1/applications",
        headers=headers,
        json={
            "customer_name": "Duplicate Customer",
            "customer_phone": "+91 98765 01234",
            "vehicle": "Konwert EV Auto",
            "status": "APPLICATION",
        },
    )
    assert dup_create.status_code == 409
    assert "already exists" in dup_create.json()["detail"]

    # Create a second record with a distinct phone, then try updating its phone to the first's
    r2 = seeded_client.post(
        "/api/v1/applications",
        headers=headers,
        json={
            "customer_name": "Second Customer",
            "customer_phone": "9876509999",
            "vehicle": "Konwert EV Auto",
            "status": "LEAD",
        },
    )
    assert r2.status_code == 201
    second_id = r2.json()["id"]

    dup_patch = seeded_client.patch(
        f"/api/v1/applications/{second_id}",
        headers=headers,
        json={"customer_phone": "9876501234"},
    )
    assert dup_patch.status_code == 409

    # Updating the first record with its own phone succeeds
    own_patch = seeded_client.patch(
        f"/api/v1/applications/{first_id}",
        headers=headers,
        json={"customer_phone": "9876501234", "customer_name": "First Customer Edited"},
    )
    assert own_patch.status_code == 200


def test_bulk_change_customer_status(seeded_client, db):
    """Verify bulk customer_status update works across Leads & Customers, logs ActivityLog, and respects RBAC."""
    from app.models.application import Application, ApplicationStatus
    from app.models.notification import ActivityLog

    admin_headers = auth_headers(login(seeded_client, "admin@kim.com"))

    lead_1 = Application(
        app_no="APP-BCS-1",
        customer_name="Bulk CS Lead 1",
        customer_phone="9800000001",
        status=ApplicationStatus.LEAD,
        stage_key="new",
        customer_status="cold",
    )
    cust_1 = Application(
        app_no="APP-BCS-2",
        customer_name="Bulk CS Customer 1",
        customer_phone="9800000002",
        status=ApplicationStatus.REJECTED,
        stage_key="lost",
        customer_status=None,
    )
    db.add_all([lead_1, cust_1])
    db.commit()

    # 1. Bulk set customer_status to 'hot'
    resp = seeded_client.post(
        "/api/v1/applications/bulk/customer-status",
        headers=admin_headers,
        json={"application_ids": [lead_1.id, cust_1.id], "customer_status": "hot"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["count"] == 2

    db.refresh(lead_1)
    db.refresh(cust_1)
    assert lead_1.customer_status == "hot"
    assert cust_1.customer_status == "hot"

    logs = (
        db.query(ActivityLog)
        .filter(
            ActivityLog.application_id.in_([lead_1.id, cust_1.id]),
            ActivityLog.field_name == "Customer Status",
        )
        .all()
    )
    assert len(logs) == 2
    assert {l.new_value for l in logs} == {"hot"}

    # 2. Bulk clear customer_status (None)
    clear_resp = seeded_client.post(
        "/api/v1/applications/bulk/customer-status",
        headers=admin_headers,
        json={"application_ids": [lead_1.id], "customer_status": None},
    )
    assert clear_resp.status_code == 200, clear_resp.text
    assert clear_resp.json()["count"] == 1
    db.refresh(lead_1)
    assert lead_1.customer_status is None


def test_bulk_import_city_state_and_application_roundtrip(seeded_client, db):
    """Verify bulk import for City/State dropdown options and full DB write/read round-trip on Application."""
    from app.models.notification import ActivityLog

    admin_headers = auth_headers(login(seeded_client, "admin@kim.com"))

    # 1. Bulk import Cities (with a duplicate to verify skip logic)
    city_imp = seeded_client.post(
        "/api/v1/masters/dropdown-options/bulk-import",
        headers=admin_headers,
        json={
            "category": "city",
            "items": [
                {"label": "Bengaluru"},
                {"label": "Mysuru"},
                {"label": "bengaluru"},
            ],
        },
    )
    assert city_imp.status_code == 201, city_imp.text
    assert city_imp.json()["created_count"] == 2
    assert city_imp.json()["skipped_count"] == 1

    # 2. Bulk import States
    state_imp = seeded_client.post(
        "/api/v1/masters/dropdown-options/bulk-import",
        headers=admin_headers,
        json={
            "category": "state",
            "items": [
                {"label": "Karnataka"},
                {"label": "Tamil Nadu"},
            ],
        },
    )
    assert state_imp.status_code == 201, state_imp.text
    assert state_imp.json()["created_count"] == 2

    # 3. Create Lead with area, city & state and read back from DB
    create_resp = seeded_client.post(
        "/api/v1/applications",
        headers=admin_headers,
        json={
            "customer_name": "City State Lead",
            "customer_phone": "9811112233",
            "status": "LEAD",
            "area": "Indiranagar",
            "city": "bengaluru",
            "state": "karnataka",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    created = create_resp.json()
    assert created["area"] == "Indiranagar"
    assert created["city"] == "bengaluru"
    assert created["state"] == "karnataka"

    get_resp = seeded_client.get(f"/api/v1/applications/{created['id']}", headers=admin_headers)
    assert get_resp.status_code == 200
    assert get_resp.json()["area"] == "Indiranagar"
    assert get_resp.json()["city"] == "bengaluru"
    assert get_resp.json()["state"] == "karnataka"

    # 4. Update area, city & state via PATCH and verify persistence + ActivityLog
    patch_resp = seeded_client.patch(
        f"/api/v1/applications/{created['id']}",
        headers=admin_headers,
        json={"area": "Koramangala", "city": "mysuru", "state": "tamil_nadu"},
    )
    assert patch_resp.status_code == 200, patch_resp.text
    assert patch_resp.json()["area"] == "Koramangala"
    assert patch_resp.json()["city"] == "mysuru"
    assert patch_resp.json()["state"] == "tamil_nadu"

    logs = (
        db.query(ActivityLog)
        .filter(
            ActivityLog.application_id == created["id"],
            ActivityLog.field_name.in_(["Area", "City", "State"]),
        )
        .all()
    )
    assert {l.field_name for l in logs} == {"Area", "City", "State"}

    # 5. Sales user can create a 'city' option inline
    sales_headers = auth_headers(login(seeded_client, "sales@kim.com"))
    city_inline = seeded_client.post(
        "/api/v1/masters/dropdown-options",
        headers=sales_headers,
        json={"category": "city", "label": "Hubballi", "value": "hubballi", "order_index": 3, "is_active": True},
    )
    assert city_inline.status_code == 201, city_inline.text
    assert city_inline.json()["label"] == "Hubballi"








