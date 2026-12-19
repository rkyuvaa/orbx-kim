from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.deps import (
    LEAD_STAGE_KEYS,
    active_opportunity_filter,
    get_current_user,
    get_financier_company_scope,
    is_lead_application,
    require_application_access,
    require_permission,
)
from app.db.session import get_db
from app.models import (
    ActivityLog,
    Application,
    ApplicationStatus,
    Notification,
    PlannedActivity,
    User,
    UserRole,
)
from app.schemas.application import (
    GlobalPlannedActivityListResponse,
    GlobalPlannedActivityOut,
    PlannedActivityCreate,
    PlannedActivityOut,
    PlannedActivityUpdate,
)

router = APIRouter(prefix="/applications", tags=["planned-activities"])
global_router = APIRouter(prefix="/planned-activities", tags=["planned-activities"])


def _to_planned_out(p: PlannedActivity) -> PlannedActivityOut:
    return PlannedActivityOut(
        id=p.id,
        application_id=p.application_id,
        activity_type_id=p.activity_type_id,
        activity_type_name=p.activity_type_name,
        subject=p.subject,
        notes=p.notes,
        due_date=p.due_date,
        status=p.status,
        assigned_to=p.assigned_to,
        assignee_name=p.assignee.full_name if p.assignee else None,
        created_by=p.created_by,
        creator_name=p.creator.full_name if p.creator else None,
        created_at=p.created_at,
        completed_at=p.completed_at,
    )


@global_router.get("", response_model=GlobalPlannedActivityListResponse)
def list_global_planned_activities(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    status_filter: str = Query("PLANNED", alias="status", pattern="^(PLANNED|COMPLETED|ALL)$"),
    bucket: str | None = Query(None, pattern="^(overdue|today|upcoming)$"),
    module: str | None = Query(None, pattern="^(LEAD|OPPORTUNITY)$"),
    activity_type_name: str | None = None,
    assigned_to_ids: str | None = None,
    q: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "activities")),
):
    """List scheduled/planned activities belonging exclusively to active Leads and Opportunities."""
    from app.models.rbac import DataScopeType
    from app.services.rbac_service import get_user_active_roles, get_user_data_scope

    query = (
        db.query(PlannedActivity, Application)
        .join(Application, PlannedActivity.application_id == Application.id)
        .filter(
            (Application.is_archived == False)
            & (Application.status != ApplicationStatus.REJECTED)
            & (~func.lower(func.coalesce(Application.stage_key, "")).in_(("lost", "rejected")))
            & ((Application.lost_reason.is_(None)) | (Application.lost_reason == ""))
        )
    )

    financier_scope_id = get_financier_company_scope(db, user)
    if financier_scope_id is not None:
        query = query.filter(
            (Application.finance_company_id == financier_scope_id) & active_opportunity_filter()
        )
    else:
        active_roles = get_user_active_roles(db, user)
        active_role_codes = {r.code.lower() for r in active_roles if r and r.code}
        if any(c in ("super_admin", "admin", "sales_manager") for c in active_role_codes) or (
            not active_role_codes and user.role == UserRole.ADMIN
        ):
            pass
        elif "finance_officer" in active_role_codes or (not active_role_codes and user.role == UserRole.FINANCE_OFFICER):
            query = query.filter(
                Application.status.in_(
                    [ApplicationStatus.FINANCE, ApplicationStatus.QUERY, ApplicationStatus.SANCTIONED]
                )
            )
        elif "delivery_team" in active_role_codes or (not active_role_codes and user.role == UserRole.DELIVERY_TEAM):
            query = query.filter(
                Application.status.in_(
                    [ApplicationStatus.DELIVERY, ApplicationStatus.DISBURSEMENT, ApplicationStatus.COMPLETED]
                )
            )
        else:
            scope_type = get_user_data_scope(db, user, "activities", "view")
            if scope_type in (DataScopeType.OWN, DataScopeType.ASSIGNED):
                query = query.filter(
                    (PlannedActivity.assigned_to == user.id) | (Application.assigned_to == user.id)
                )

    lead_cond = (Application.status == ApplicationStatus.LEAD) | (
        func.lower(func.coalesce(Application.stage_key, "")).in_(LEAD_STAGE_KEYS)
    )

    if module == "LEAD":
        query = query.filter(lead_cond)
    elif module == "OPPORTUNITY":
        query = query.filter(~lead_cond)

    if activity_type_name:
        query = query.filter(func.lower(PlannedActivity.activity_type_name) == activity_type_name.strip().lower())

    if assigned_to_ids:
        raw_parts = [p.strip().lower() for p in assigned_to_ids.split(",") if p.strip()]
        include_unassigned = "unassigned" in raw_parts
        user_ids = [int(p) for p in raw_parts if p != "unassigned" and p.isdigit()]
        conds = []
        if user_ids:
            conds.append(PlannedActivity.assigned_to.in_(user_ids))
        if include_unassigned:
            conds.append(PlannedActivity.assigned_to.is_(None))
        if conds:
            query = query.filter(or_(*conds))

    if q and q.strip():
        terms = [t.strip() for t in q.split(",") if t.strip()]
        if terms:
            term_filters = []
            for term in terms:
                like = f"%{term.lower()}%"
                term_filters.append(
                    or_(
                        func.lower(Application.app_no).like(like),
                        func.lower(Application.customer_name).like(like),
                        Application.customer_phone.like(f"%{term}%"),
                        func.lower(PlannedActivity.subject).like(like),
                        func.lower(func.coalesce(PlannedActivity.notes, "")).like(like),
                        func.lower(PlannedActivity.activity_type_name).like(like),
                    )
                )
            query = query.filter(or_(*term_filters))

    if date_from:
        query = query.filter(PlannedActivity.due_date >= date_from)
    if date_to:
        query = query.filter(PlannedActivity.due_date <= date_to)

    now_utc = datetime.now(timezone.utc)
    today_start = now_utc.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = today_start + timedelta(days=1)

    planned_base = query.filter(PlannedActivity.status == "PLANNED")
    counts = {
        "planned": planned_base.count(),
        "overdue": planned_base.filter(
            PlannedActivity.due_date.isnot(None), PlannedActivity.due_date < today_start
        ).count(),
        "today": planned_base.filter(
            PlannedActivity.due_date.isnot(None),
            PlannedActivity.due_date >= today_start,
            PlannedActivity.due_date < today_end,
        ).count(),
        "upcoming": planned_base.filter(
            or_(PlannedActivity.due_date.is_(None), PlannedActivity.due_date >= today_end)
        ).count(),
        "completed": query.filter(PlannedActivity.status == "COMPLETED").count(),
    }

    if status_filter != "ALL":
        query = query.filter(PlannedActivity.status == status_filter)

    if bucket == "overdue":
        query = query.filter(
            PlannedActivity.status == "PLANNED",
            PlannedActivity.due_date.isnot(None),
            PlannedActivity.due_date < today_start,
        )
    elif bucket == "today":
        query = query.filter(
            PlannedActivity.status == "PLANNED",
            PlannedActivity.due_date.isnot(None),
            PlannedActivity.due_date >= today_start,
            PlannedActivity.due_date < today_end,
        )
    elif bucket == "upcoming":
        query = query.filter(
            PlannedActivity.status == "PLANNED",
            or_(PlannedActivity.due_date.is_(None), PlannedActivity.due_date >= today_end),
        )

    total = query.count()
    if status_filter == "COMPLETED":
        query = query.order_by(PlannedActivity.completed_at.desc(), PlannedActivity.created_at.desc())
    else:
        query = query.order_by(PlannedActivity.due_date.asc().nulls_last(), PlannedActivity.created_at.desc())

    rows = query.offset((page - 1) * page_size).limit(page_size).all()

    items: list[GlobalPlannedActivityOut] = []
    for p, app in rows:
        mod = "LEAD" if is_lead_application(app, db) else "OPPORTUNITY"
        base_out = _to_planned_out(p)
        items.append(
            GlobalPlannedActivityOut(
                **base_out.model_dump(),
                app_no=app.app_no,
                customer_name=app.customer_name or "",
                customer_phone=app.customer_phone or "",
                module=mod,
                app_status=app.status,
                stage_key=getattr(app, "stage_key", None),
            )
        )

    return GlobalPlannedActivityListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
        counts=counts,
    )


@router.get("/{app_id}/planned-activities", response_model=list[PlannedActivityOut])
def list_planned_activities(
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("view", "activities")),
):
    planned = (
        db.query(PlannedActivity)
        .filter(PlannedActivity.application_id == app.id)
        .order_by(PlannedActivity.created_at.desc())
        .all()
    )
    return [_to_planned_out(p) for p in planned]


@router.post("/{app_id}/planned-activities", response_model=PlannedActivityOut, status_code=status.HTTP_201_CREATED)
def create_planned_activity(
    app_id: int,
    payload: PlannedActivityCreate,
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("create", "activities")),
):
    act = PlannedActivity(
        application_id=app.id,
        activity_type_id=payload.activity_type_id,
        activity_type_name=payload.activity_type_name,
        subject=payload.subject,
        notes=payload.notes,
        due_date=payload.due_date,
        status="PLANNED",
        assigned_to=payload.assigned_to or user.id,
        created_by=user.id,
    )
    db.add(act)
    db.flush()

    # Log inside ActivityLog for the application
    log_value = f"[{payload.activity_type_name}] {payload.subject}"
    if payload.notes:
        log_value += f" — {payload.notes}"
    db.add(
        ActivityLog(
            application_id=app.id,
            actor_id=user.id,
            field_name="Activity Planned",
            old_value=None,
            new_value=log_value,
        )
    )

    # Always notify the assignee so the activity appears in their inbox
    assignee_id = payload.assigned_to or user.id
    assignee_label = "assigned to you" if assignee_id != user.id else "you scheduled"
    db.add(
        Notification(
            user_id=assignee_id,
            message=f"Activity {assignee_label}: [{payload.activity_type_name}] {payload.subject} for {app.app_no}",
        )
    )

    db.commit()
    db.refresh(act)
    from app.services.automove_service import evaluate_automove_rules

    evaluate_automove_rules(db, app, user)
    return _to_planned_out(act)


@router.patch("/{app_id}/planned-activities/{act_id}", response_model=PlannedActivityOut)
def update_planned_activity(
    app_id: int,
    act_id: int,
    payload: PlannedActivityUpdate,
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "activities")),
):
    act = db.get(PlannedActivity, act_id)
    if not act or act.application_id != app.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Planned activity not found")

    old_status = act.status
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(act, field, value)

    if payload.status == "COMPLETED" and old_status != "COMPLETED":
        act.completed_at = datetime.now(timezone.utc)
        db.add(
            ActivityLog(
                application_id=app.id,
                actor_id=user.id,
                field_name="Activity Completed",
                old_value=f"[{act.activity_type_name}] {act.subject}",
                new_value="COMPLETED",
            )
        )

    db.add(act)
    db.commit()
    db.refresh(act)
    from app.services.automove_service import evaluate_automove_rules

    evaluate_automove_rules(db, app, user)
    return _to_planned_out(act)