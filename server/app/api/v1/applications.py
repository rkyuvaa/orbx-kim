import base64
import io
import logging
import mimetypes
import re
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

from app.core.deps import (
    LEAD_STAGE_KEYS,
    active_opportunity_filter,
    can_access_application,
    get_application_resource,
    get_current_user,
    get_financier_company_scope,
    is_active_opportunity_record,
    is_lead_application,
    require_application_access,
    require_permission,
)
from app.db.session import engine, get_db
from app.models import (
    Activity,
    ActivityLog,
    ActivityType,
    Application,
    ApplicationStatus,
    CrmLeadCustomFieldValue,
    CrmTab,
    CrmTabField,
    Disbursement,
    DisbursementStatus,
    Document,
    FinanceCompany,
    FinanceStatus,
    FinanceSubmission,
    User,
    UserRole,
    VehicleModel,
)
from app.schemas.application import (
    ApplicationCreate,
    ApplicationListResponse,
    ApplicationOut,
    ApplicationUpdate,
    BulkAssignRequest,
    BulkCustomerStatusRequest,
    BulkDeleteRequest,
    BulkExportRequest,
    BulkStatusChangeRequest,
    TabCounts,
)
from app.schemas.master import (
    CrmLeadCustomFieldValueOut,
    CrmLeadCustomFieldValueSave,
    ToggleVerificationInput,
    VerificationDocumentOut,
)
from app.schemas.notifications import ActivityLogCreate, ActivityLogOut
from app.services.aging import aging_tone, duration_between, format_aging
from app.services.auth import next_app_no, touch_application
from app.services.automove_service import evaluate_automove_rules
from app.services.ocr_analyzer import analyze_document_quality

router = APIRouter(prefix="/applications", tags=["applications"])

RECENT_WINDOW = 50


def _to_out(app: Application) -> ApplicationOut:
    stg_key = getattr(app, "stage_key", None)
    if not stg_key:
        stg_key = "new" if app.status == ApplicationStatus.LEAD else "applications"
    return ApplicationOut(
        id=app.id,
        app_no=app.app_no,
        customer_name=app.customer_name or "",
        customer_phone=app.customer_phone or "",
        vehicle=app.vehicle or "",
        vehicle_number=getattr(app, "vehicle_number", None),
        vehicle_year=getattr(app, "vehicle_year", None),
        fuel_type=getattr(app, "fuel_type", None),
        customer_status=getattr(app, "customer_status", None),
        coupon_code=getattr(app, "coupon_code", None),
        area=getattr(app, "area", None),
        city=getattr(app, "city", None),
        state=getattr(app, "state", None),
        lost_reason=getattr(app, "lost_reason", None),
        lost_remarks=getattr(app, "lost_remarks", None),
        notes=getattr(app, "notes", None),
        amount=float(app.amount) if app.amount is not None else 0.0,
        status=app.status,
        stage_key=stg_key,
        lead_source=getattr(app, "lead_source", None),
        lead_score=getattr(app, "lead_score", 0) or 0,
        is_archived=bool(getattr(app, "is_archived", False)),
        finance_company_id=app.finance_company_id,
        finance_company_name=app.finance_company.name if app.finance_company else None,
        vehicle_model_id=app.vehicle_model_id,
        vehicle_price=float(app.vehicle_price) if app.vehicle_price is not None else None,
        down_payment=float(app.down_payment) if app.down_payment is not None else None,
        assigned_to=app.assigned_to,
        assigned_to_name=app.assigned_user.full_name if app.assigned_user else None,
        created_at=app.created_at,
        updated_at=app.updated_at,
        aging_label=format_aging(duration_between(app.updated_at)),
        aging_tone=aging_tone(duration_between(app.updated_at)),
    )


def _pending_action_condition():
    from sqlalchemy import exists, or_
    sub1 = exists().where(
        (FinanceSubmission.application_id == Application.id)
        & (FinanceSubmission.status == FinanceStatus.QUERY)
        & (FinanceSubmission.query_note.isnot(None))
    )
    sub2 = exists().where(
        (Disbursement.application_id == Application.id)
        & (Disbursement.status == DisbursementStatus.PENDING_UTR)
    )
    return or_(
        (Application.status == ApplicationStatus.QUERY) & sub1,
        (Application.status == ApplicationStatus.DISBURSEMENT) & sub2,
    )


def _recent_ids(db: Session) -> list[int]:
    return [
        r[0]
        for r in db.query(Application.id)
        .filter(Application.status != ApplicationStatus.LEAD)
        .order_by(Application.created_at.desc())
        .limit(RECENT_WINDOW)
        .all()
    ]


def _is_financier_tab_field(field: CrmTabField | None) -> bool:
    """Identify whether a custom tab field represents Financier selection."""
    if not field or getattr(field, "is_archived", False):
        return False
    if (getattr(field, "field_type", "") or "").lower() not in ("dropdown", "text"):
        return False
    text = f"{field.name or ''} {field.label or ''}".lower()
    text_norm = re.sub(r"[^a-z0-9]+", " ", text).strip()
    excluded = ("document", "remark", "note", "status", "date", "amount", "score", "email", "phone", "comment")
    if any(tok in text_norm for tok in excluded):
        return False
    return any(tok in text_norm for tok in ("financier", "finance company", "finance partner"))


def _resolve_finance_company_from_value(
    db: Session,
    raw_val: str | None,
    field: CrmTabField | None = None,
) -> FinanceCompany | None:
    """Resolve a FinanceCompany by numeric ID, option label mapping, or case-insensitive name."""
    if not raw_val or not raw_val.strip():
        return None
    val_clean = raw_val.strip()
    if val_clean.isdigit():
        fc = db.get(FinanceCompany, int(val_clean))
        if fc:
            return fc

    candidate_names = [val_clean]
    if field and getattr(field, "options", None):
        for opt in field.options or []:
            if not isinstance(opt, dict):
                continue
            ov = str(opt.get("value") or "").strip()
            ol = str(opt.get("label") or "").strip()
            if ov.lower() == val_clean.lower() and ol:
                candidate_names.append(ol)
            if ol.lower() == val_clean.lower() and ov.isdigit():
                fc = db.get(FinanceCompany, int(ov))
                if fc:
                    return fc

    for cand in candidate_names:
        fc = (
            db.query(FinanceCompany)
            .filter(func.lower(func.trim(FinanceCompany.name)) == cand.lower())
            .first()
        )
        if fc:
            return fc
    return None


def _sync_financier_custom_fields(db: Session, app: Application) -> None:
    """Mirror Application.finance_company_id into any active Financier custom tab fields."""
    financier_fields = [
        f
        for f in db.query(CrmTabField).filter(CrmTabField.is_archived == False).all()
        if _is_financier_tab_field(f)
    ]
    if not financier_fields:
        return

    fc = db.get(FinanceCompany, app.finance_company_id) if app.finance_company_id else None
    for f in financier_fields:
        sync_val = ""
        if fc:
            sync_val = fc.name
            for opt in f.options or []:
                if not isinstance(opt, dict):
                    continue
                ov = str(opt.get("value") or "").strip()
                ol = str(opt.get("label") or "").strip()
                if ov == str(fc.id) or ol.lower() == fc.name.strip().lower() or ov.lower() == fc.name.strip().lower():
                    sync_val = ov or ol
                    break
        existing = (
            db.query(CrmLeadCustomFieldValue)
            .filter(
                CrmLeadCustomFieldValue.application_id == app.id,
                CrmLeadCustomFieldValue.field_id == f.id,
            )
            .first()
        )
        if existing:
            existing.value = sync_val
        elif sync_val:
            db.add(
                CrmLeadCustomFieldValue(
                    application_id=app.id,
                    field_id=f.id,
                    value=sync_val,
                    file_metadata=None,
                    is_verified=False,
                )
            )


def _tab_counts(db: Session, user: User, scope: str) -> TabCounts:
    base = db.query(Application)
    financier_id = get_financier_company_scope(db, user)
    if financier_id is not None:
        base = base.filter(
            (Application.finance_company_id == financier_id) & active_opportunity_filter()
        )
    if scope == "recent":
        recent_ids = _recent_ids(db)
        if recent_ids:
            base = base.filter(Application.id.in_(recent_ids))
    all_count = base.count()
    mine = base.filter(Application.assigned_to == user.id).count()
    pending = base.filter(_pending_action_condition()).count()
    return TabCounts(all=all_count, mine=mine, pending=pending)


def _customer_bucket_cond(bucket: str):
    b = bucket.lower().strip()
    if b == "archived":
        return Application.is_archived == True
    if b == "won":
        return (Application.is_archived == False) & (
            (Application.status == ApplicationStatus.COMPLETED)
            | (func.lower(Application.stage_key).in_(("completed", "won")))
        )
    # lost
    return (Application.is_archived == False) & (
        (Application.status == ApplicationStatus.REJECTED)
        | (Application.lost_reason.isnot(None) & (Application.lost_reason != ""))
        | (func.lower(Application.stage_key).in_(("lost", "rejected", "not_interested", "not-interested")))
    )


def _module_resource(module: str | None) -> str:
    mod_upper = (module or "").upper().strip()
    if mod_upper == "OPPORTUNITY":
        return "opportunities"
    if mod_upper == "CUSTOMER":
        return "customers"
    return "leads"


def _require_module_view(
    module: str | None = Query(None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> User:
    from app.services.rbac_service import can_user

    if module:
        resource = _module_resource(module)
        if not can_user(db, user, "view", resource):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: require {resource}:view",
            )
        return user

    if not any(can_user(db, user, "view", res) for res in ("leads", "opportunities", "customers")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: require leads:view",
        )
    return user


def _filtered_query(
    db: Session,
    user: User,
    scope: str,
    tab: str,
    q: str | None,
    status_filter: ApplicationStatus | None,
    finance_company_id: int | None,
    date_from: datetime | None,
    date_to: datetime | None,
    stage_key: str | None = None,
    module: str | None = None,
    date_field: str = "created_at",
    assigned_to_ids: str | None = None,
    lead_sources: str | None = None,
    stage_keys: str | None = None,
    customer_statuses: str | None = None,
):
    query = db.query(Application)

    if module:
        mod_upper = module.upper()
        if mod_upper == "LEAD":
            query = query.filter(
                (Application.is_archived == False)
                & (Application.status != ApplicationStatus.REJECTED)
                & (~func.lower(func.coalesce(Application.stage_key, "")).in_(("lost", "rejected")))
                & (
                    (Application.status == ApplicationStatus.LEAD)
                    | (func.lower(Application.stage_key).in_(LEAD_STAGE_KEYS))
                )
            )
        elif mod_upper == "OPPORTUNITY":
            query = query.filter(active_opportunity_filter())
        elif mod_upper == "CUSTOMER":
            query = query.filter(
                or_(
                    _customer_bucket_cond("won"),
                    _customer_bucket_cond("lost"),
                    _customer_bucket_cond("archived"),
                )
            )

    # Apply Financier-scoped user isolation (takes precedence across all Opportunity stages)
    financier_scope_id = get_financier_company_scope(db, user)
    if financier_scope_id is not None:
        query = query.filter(
            (Application.finance_company_id == financier_scope_id) & active_opportunity_filter()
        )
    else:
        # Apply RBAC role & data-scope filtering (consistent with can_access_application)
        from app.models.rbac import DataScopeType
        from app.services.rbac_service import get_user_active_roles, get_user_data_scope

        active_roles = get_user_active_roles(db, user)
        active_role_codes = {r.code.lower() for r in active_roles if r and r.code}

        if any(c in ("super_admin", "admin", "sales_manager") for c in active_role_codes) or (
            not active_role_codes and user.role == UserRole.ADMIN
        ):
            pass
        elif "finance_officer" in active_role_codes or (not active_role_codes and user.role == UserRole.FINANCE_OFFICER):
            # Finance officers see applications in finance-related stages
            finance_stages = [
                ApplicationStatus.FINANCE,
                ApplicationStatus.QUERY,
                ApplicationStatus.SANCTIONED,
            ]
            query = query.filter(Application.status.in_(finance_stages))
        elif "delivery_team" in active_role_codes or (not active_role_codes and user.role == UserRole.DELIVERY_TEAM):
            # Delivery team sees applications in delivery/disbursement stages
            delivery_stages = [
                ApplicationStatus.DELIVERY,
                ApplicationStatus.DISBURSEMENT,
                ApplicationStatus.COMPLETED,
            ]
            query = query.filter(Application.status.in_(delivery_stages))
        else:
            target_resource = _module_resource(module)
            scope_type = get_user_data_scope(db, user, target_resource, "view")
            if scope_type in (DataScopeType.OWN, DataScopeType.ASSIGNED):
                query = query.filter(
                    (Application.assigned_to == user.id) | (Application.assigned_to.is_(None))
                )

    if scope == "recent":
        recent_ids = _recent_ids(db)
        query = query.filter(Application.id.in_(recent_ids)) if recent_ids else query.filter(False)
    if tab == "mine":
        query = query.filter(Application.assigned_to == user.id)
    elif tab == "pending":
        query = query.filter(_pending_action_condition())
    if status_filter:
        query = query.filter(Application.status == status_filter)
    if finance_company_id:
        query = query.filter(Application.finance_company_id == finance_company_id)
    date_col = Application.updated_at if date_field == "updated_at" else Application.created_at
    if date_from:
        query = query.filter(date_col >= date_from)
    if date_to:
        query = query.filter(date_col <= date_to)
    if q:
        terms = [t.strip() for t in q.split(",") if t.strip()]
        if terms:
            term_filters = []
            for term in terms:
                like = f"%{term}%"
                term_filters.append(
                    or_(
                        func.lower(Application.app_no).like(like.lower()),
                        func.lower(Application.customer_name).like(like.lower()),
                        Application.customer_phone.like(like),
                        func.lower(Application.vehicle).like(like.lower()),
                    )
                )
            query = query.filter(or_(*term_filters))
    if assigned_to_ids:
        raw_parts = [p.strip().lower() for p in assigned_to_ids.split(",") if p.strip()]
        include_unassigned = "unassigned" in raw_parts
        user_ids: list[int] = []
        for p in raw_parts:
            if p.isdigit():
                user_ids.append(int(p))
        assignee_conds = []
        if user_ids:
            assignee_conds.append(Application.assigned_to.in_(user_ids))
        if include_unassigned:
            assignee_conds.append(Application.assigned_to.is_(None))
        if assignee_conds:
            query = query.filter(or_(*assignee_conds))
    if lead_sources:
        src_vals = [s.strip().lower() for s in lead_sources.split(",") if s.strip()]
        if src_vals:
            query = query.filter(func.lower(Application.lead_source).in_(src_vals))
    if stage_keys:
        sk_vals = [s.strip().lower() for s in stage_keys.split(",") if s.strip()]
        if sk_vals:
            sk_conds = [func.lower(Application.stage_key).in_(sk_vals)]
            if "new" in sk_vals:
                sk_conds.append(Application.stage_key.is_(None))
            query = query.filter(or_(*sk_conds))
    if customer_statuses:
        cs_vals = [s.strip().lower() for s in customer_statuses.split(",") if s.strip()]
        if cs_vals:
            query = query.filter(func.lower(Application.customer_status).in_(cs_vals))
    if stage_key:
        sk_lower = stage_key.lower().strip()
        if module and module.upper() == "CUSTOMER" and sk_lower in ("won", "lost", "archived"):
            query = query.filter(_customer_bucket_cond(sk_lower))
        elif sk_lower in LEAD_STAGE_KEYS:
            if sk_lower in ("new", "lead", "leads"):
                query = query.filter(
                    func.lower(Application.stage_key).in_(("new", "lead", "leads"))
                    | (Application.stage_key.is_(None))
                )
            elif sk_lower in ("not_interested", "not-interested"):
                query = query.filter(
                    func.lower(Application.stage_key).in_(("not_interested", "not-interested"))
                )
            elif sk_lower in ("ready_to_convert", "ready-to-convert"):
                query = query.filter(
                    func.lower(Application.stage_key).in_(("ready_to_convert", "ready-to-convert"))
                )
            else:
                query = query.filter(func.lower(Application.stage_key) == sk_lower)
        else:
            from app.models.pipeline_stage import PipelineStage as PipelineStageModel
            from app.services.dashboard import STATUS_KEY_MAP
            stage = db.query(PipelineStageModel).filter(PipelineStageModel.key == stage_key).first()
            target_status = stage.status if (stage and stage.status) else None
            if not target_status:
                target_status = STATUS_KEY_MAP.get(sk_lower)
                if not target_status and stage:
                    target_status = STATUS_KEY_MAP.get(stage.label.lower())
            if target_status:
                query = query.filter(Application.status == target_status)
    return query


def _stage_counts(
    db: Session,
    user: User,
    scope: str,
    tab: str,
    q: str | None,
    finance_company_id: int | None,
    date_from: datetime | None,
    date_to: datetime | None,
    module: str | None,
    date_field: str = "created_at",
    assigned_to_ids: str | None = None,
    lead_sources: str | None = None,
    stage_keys: str | None = None,
    customer_statuses: str | None = None,
) -> dict[str, int]:
    base_query = _filtered_query(
        db, user, scope, tab, q, status_filter=None, finance_company_id=finance_company_id,
        date_from=date_from, date_to=date_to, stage_key=None, module=module, date_field=date_field,
        assigned_to_ids=assigned_to_ids, lead_sources=lead_sources, stage_keys=stage_keys,
        customer_statuses=customer_statuses,
    )

    if module and module.upper() == "CUSTOMER":
        return {
            "won": base_query.filter(_customer_bucket_cond("won")).count(),
            "lost": base_query.filter(_customer_bucket_cond("lost")).count(),
            "archived": base_query.filter(_customer_bucket_cond("archived")).count(),
        }

    stage_key_counts = base_query.with_entities(Application.stage_key, func.count(Application.id)).group_by(Application.stage_key).all()
    status_counts = base_query.with_entities(Application.status, func.count(Application.id)).group_by(Application.status).all()

    res: dict[str, int] = {}
    for sk, cnt in stage_key_counts:
        if sk:
            res[sk.lower().strip()] = cnt
    for st, cnt in status_counts:
        if st:
            st_str = st.value if hasattr(st, "value") else str(st)
            res[st_str.lower().strip()] = cnt
    return res


@router.get("", response_model=ApplicationListResponse)
def list_applications(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    scope: str = Query("all", pattern="^(all|recent)$"),
    tab: str = Query("all", pattern="^(all|mine|pending)$"),
    q: str | None = None,
    status: ApplicationStatus | None = None,
    finance_company_id: int | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    date_field: str = Query("created_at", pattern="^(created_at|updated_at)$"),
    stage_key: str | None = None,
    assigned_to_ids: str | None = None,
    lead_sources: str | None = None,
    stage_keys: str | None = None,
    customer_statuses: str | None = None,
    module: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(_require_module_view),
):
    query = _filtered_query(
        db, user, scope, tab, q, status, finance_company_id, date_from, date_to, stage_key, module, date_field,
        assigned_to_ids, lead_sources, stage_keys, customer_statuses,
    )
    total = query.count()
    items = (
        query.order_by(Application.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return ApplicationListResponse(
        items=[_to_out(a) for a in items],
        total=total,
        page=page,
        page_size=page_size,
        tab_counts=_tab_counts(db, user, scope),
        stage_counts=_stage_counts(
            db, user, scope, tab, q, finance_company_id, date_from, date_to, module, date_field,
            assigned_to_ids, lead_sources, stage_keys, customer_statuses,
        ),
    )


@router.get("/matching-ids")
def list_matching_application_ids(
    scope: str = Query("all", pattern="^(all|recent)$"),
    tab: str = Query("all", pattern="^(all|mine|pending)$"),
    q: str | None = None,
    status: ApplicationStatus | None = None,
    finance_company_id: int | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    date_field: str = Query("created_at", pattern="^(created_at|updated_at)$"),
    stage_key: str | None = None,
    assigned_to_ids: str | None = None,
    lead_sources: str | None = None,
    stage_keys: str | None = None,
    customer_statuses: str | None = None,
    module: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(_require_module_view),
):
    """Return all matching application IDs across all pages for Select All."""
    query = _filtered_query(
        db, user, scope, tab, q, status, finance_company_id, date_from, date_to, stage_key, module, date_field,
        assigned_to_ids, lead_sources, stage_keys, customer_statuses,
    )
    rows = query.with_entities(Application.id).order_by(Application.created_at.desc()).all()
    ids = [r[0] for r in rows]
    return {"ids": ids, "total": len(ids)}


@router.post("/export", response_model=list[ApplicationOut])
def export_selected_applications(
    payload: BulkExportRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Return full details for the selected application IDs for export."""
    from sqlalchemy.orm import joinedload
    from app.models.rbac import DataScopeType
    from app.services.rbac_service import can_user, get_user_active_roles, get_user_data_scope

    if not any(can_user(db, user, "export", res) for res in ("leads", "opportunities", "customers")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Permission denied: require export permission",
        )

    apps = (
        db.query(Application)
        .options(joinedload(Application.assigned_user), joinedload(Application.finance_company))
        .filter(Application.id.in_(payload.application_ids))
        .order_by(Application.created_at.desc())
        .all()
    )

    active_roles = get_user_active_roles(db, user)
    active_role_codes = {r.code.lower() for r in active_roles if r and r.code}
    financier_scope_id = get_financier_company_scope(db, user)
    if financier_scope_id is not None:
        accessible = [
            a
            for a in apps
            if a.finance_company_id == financier_scope_id and is_active_opportunity_record(a, db)
        ]
        return [_to_out(a) for a in accessible]

    is_unrestricted = any(c in ("super_admin", "admin", "sales_manager") for c in active_role_codes) or (
        not active_role_codes and user.role == UserRole.ADMIN
    )
    if is_unrestricted:
        return [_to_out(a) for a in apps]

    # Pre-resolve scopes & permissions once to avoid N+1 RBAC queries per exported row
    can_export_res = {res: (can_user(db, user, "view", res) or can_user(db, user, "edit", res)) for res in ("leads", "opportunities", "customers")}
    scope_by_res = {res: get_user_data_scope(db, user, res, "view") for res in ("leads", "opportunities", "customers")}
    is_fin = "finance_officer" in active_role_codes or (not active_role_codes and user.role == UserRole.FINANCE_OFFICER)
    is_del = "delivery_team" in active_role_codes or (not active_role_codes and user.role == UserRole.DELIVERY_TEAM)

    accessible: list[Application] = []
    for a in apps:
        sk = (getattr(a, "stage_key", None) or "").lower().strip()
        if a.status == ApplicationStatus.LEAD or sk in LEAD_STAGE_KEYS:
            res = "leads"
        elif getattr(a, "is_archived", False) or a.status in (ApplicationStatus.COMPLETED, ApplicationStatus.REJECTED) or sk in ("won", "lost", "archived"):
            res = "customers"
        else:
            res = "opportunities"

        if can_export_res[res]:
            if scope_by_res[res] == DataScopeType.ALL or a.assigned_to is None or a.assigned_to == user.id:
                accessible.append(a)
                continue
        if is_fin and a.status in (ApplicationStatus.FINANCE, ApplicationStatus.QUERY, ApplicationStatus.SANCTIONED):
            accessible.append(a)
        elif is_del and a.status in (ApplicationStatus.DELIVERY, ApplicationStatus.DISBURSEMENT, ApplicationStatus.COMPLETED):
            accessible.append(a)

    return [_to_out(a) for a in accessible]


@router.get("/{app_id}", response_model=ApplicationOut)
def get_application(
    app: Application = Depends(require_application_access),
):
    return _to_out(app)


def _activity_log_to_out(log: ActivityLog) -> ActivityLogOut:
    actor_name = None
    if getattr(log, "actor", None):
        actor_name = getattr(log.actor, "full_name", None) or getattr(log.actor, "email", None)
    created_at = log.created_at
    if created_at is not None and created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    return ActivityLogOut(
        id=log.id,
        application_id=log.application_id,
        actor_id=log.actor_id,
        actor_name=actor_name,
        field_name=log.field_name,
        old_value=log.old_value,
        new_value=log.new_value,
        created_at=created_at,
    )


@router.get("/{app_id}/activity", response_model=list[ActivityLogOut])
def get_application_activity(
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
):
    try:
        logs = (
            db.query(ActivityLog)
            .filter(ActivityLog.application_id == app.id)
            .order_by(ActivityLog.created_at.desc())
            .all()
        )
        return [_activity_log_to_out(log) for log in logs]
    except Exception as e:
        logger.error(f"Error fetching application activity: {e}")
        return []


@router.post("/{app_id}/activity", response_model=ActivityLogOut, status_code=status.HTTP_201_CREATED)
def create_application_activity(
    payload: ActivityLogCreate,
    app: Application = Depends(require_application_access),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record a manual user log entry in the application's Change Log."""
    log = ActivityLog(
        application_id=app.id,
        actor_id=user.id,
        field_name="User Log",
        old_value=None,
        new_value=payload.message,
    )
    db.add(log)
    touch_application(db, app)
    db.commit()
    db.refresh(log)
    evaluate_automove_rules(db, app, user)
    return _activity_log_to_out(log)


def _normalize_phone(phone: str | None) -> str:
    digits = re.sub(r"\D", "", phone or "")
    return digits[-10:] if len(digits) >= 10 else digits


def _find_duplicate_phone(
    db: Session,
    phone: str | None,
    exclude_id: int | None = None,
) -> Application | None:
    norm = _normalize_phone(phone)
    if not norm:
        return None
    suffix = norm[-4:] if len(norm) >= 4 else norm
    q = db.query(Application).filter(Application.customer_phone.like(f"%{suffix}%"))
    if exclude_id is not None:
        q = q.filter(Application.id != exclude_id)
    for candidate in q.all():
        if _normalize_phone(candidate.customer_phone) == norm:
            return candidate
    return None


@router.post("", response_model=ApplicationOut, status_code=status.HTTP_201_CREATED)
def create_application(
    payload: ApplicationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    from app.services.rbac_service import can_user

    app_status = payload.status or ApplicationStatus.LEAD
    target_resource = "leads" if app_status == ApplicationStatus.LEAD else "opportunities"
    if not (can_user(db, user, "create", target_resource) or can_user(db, user, "create", "leads")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Permission denied: require {target_resource}:create",
        )

    financier_scope_id = get_financier_company_scope(db, user)
    if financier_scope_id is not None and app_status == ApplicationStatus.LEAD:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Financier-assigned users cannot create Leads",
        )

    dup = _find_duplicate_phone(db, payload.customer_phone)
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A CRM record with mobile number {payload.customer_phone} already exists ({dup.app_no} - {dup.customer_name})",
        )
    try:
        app_number = next_app_no(db)
        app_status = payload.status or ApplicationStatus.LEAD
        stg_key = payload.stage_key
        if not stg_key:
            stg_key = "new" if app_status == ApplicationStatus.LEAD else "applications"

        vehicle_name = payload.vehicle or ""
        if not vehicle_name and payload.vehicle_model_id:
            vm = db.get(VehicleModel, payload.vehicle_model_id)
            if vm:
                vehicle_name = vm.name

        assigned_to_id = payload.assigned_to if payload.assigned_to else user.id
        resolved_finance_company_id = (
            financier_scope_id if financier_scope_id is not None else payload.finance_company_id
        )
        if resolved_finance_company_id is not None and not db.get(FinanceCompany, resolved_finance_company_id):
            raise HTTPException(status_code=400, detail="Invalid finance company")

        app = Application(
            app_no=app_number,
            customer_name=payload.customer_name,
            customer_phone=payload.customer_phone,
            vehicle=vehicle_name,
            vehicle_number=payload.vehicle_number,
            vehicle_year=payload.vehicle_year,
            fuel_type=payload.fuel_type,
            customer_status=payload.customer_status,
            coupon_code=payload.coupon_code,
            area=payload.area,
            city=payload.city,
            state=payload.state,
            lost_reason=payload.lost_reason,
            lost_remarks=payload.lost_remarks,
            notes=payload.notes,
            amount=payload.amount or 0.0,
            status=app_status,
            stage_key=stg_key,
            lead_source=payload.lead_source,
            finance_company_id=resolved_finance_company_id,
            vehicle_model_id=payload.vehicle_model_id,
            vehicle_price=payload.vehicle_price,
            down_payment=payload.down_payment,
            assigned_to=assigned_to_id,
        )
        db.add(app)
        db.flush()
        if resolved_finance_company_id is not None:
            _sync_financier_custom_fields(db, app)
        db.add(
            Activity(
                application_id=app.id,
                actor_id=user.id,
                action=f"Created application {app.app_no}",
            )
        )
        if payload.user_log and payload.user_log.strip():
            db.add(
                ActivityLog(
                    application_id=app.id,
                    actor_id=user.id,
                    field_name="User Log",
                    old_value=None,
                    new_value=payload.user_log.strip(),
                )
            )
        db.commit()
        db.refresh(app)
        if app.status != ApplicationStatus.LEAD:
            evaluate_automove_rules(db, app, user)
            db.refresh(app)
        return _to_out(app)
    except Exception as err:
        db.rollback()
        import logging
        logging.error(f"Error creating application: {err}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Could not create application: {str(err)}")


@router.patch("/{app_id}", response_model=ApplicationOut)
def update_application(
    app_id: int,
    payload: ApplicationUpdate,
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    from app.services.rbac_service import can_user

    financier_scope_id = get_financier_company_scope(db, user)
    target_resource = get_application_resource(app, db)
    scope_record = app if financier_scope_id is None else None
    if not (
        can_user(db, user, "edit", target_resource, scope_record)
        or can_user(db, user, "edit", "leads", scope_record)
        or (
            financier_scope_id is not None
            and app.finance_company_id == financier_scope_id
            and user.role == UserRole.FINANCE_OFFICER
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Permission denied: require {target_resource}:edit",
        )

    data = payload.model_dump(exclude_unset=True)

    if financier_scope_id is not None and "finance_company_id" in data:
        if data["finance_company_id"] != financier_scope_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Financier-assigned users cannot reassign the Financier of an Opportunity",
            )
    if data.get("finance_company_id") is not None and not db.get(FinanceCompany, data["finance_company_id"]):
        raise HTTPException(status_code=400, detail="Invalid finance company")

    if "customer_phone" in data and data["customer_phone"]:
        if _normalize_phone(data["customer_phone"]) != _normalize_phone(app.customer_phone):
            dup = _find_duplicate_phone(db, data["customer_phone"], exclude_id=app.id)
            if dup is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"A CRM record with mobile number {data['customer_phone']} already exists ({dup.app_no} - {dup.customer_name})",
                )

    # Track field changes for activity log
    field_mapping = {
        'customer_name': 'Customer Name',
        'customer_phone': 'Customer Phone',
        'vehicle': 'Vehicle',
        'vehicle_number': 'Vehicle Number',
        'vehicle_year': 'Vehicle Year',
        'fuel_type': 'Fuel Type',
        'customer_status': 'Customer Status',
        'coupon_code': 'Coupon Code',
        'area': 'Area',
        'city': 'City',
        'state': 'State',
        'lost_reason': 'Lost Reason',
        'lost_remarks': 'Lost Remarks',
        'notes': 'Notes',
        'is_archived': 'Archived',
        'amount': 'Loan Amount',
        'status': 'Status',
        'stage_key': 'Stage',
        'lead_source': 'Lead Source',
        'finance_company_id': 'Finance Company',
        'vehicle_model_id': 'Vehicle Model',
        'vehicle_price': 'Vehicle Price',
        'down_payment': 'Down Payment',
        'assigned_to': 'Responsible',
    }

    if payload.stage_key is not None:
        from app.models.pipeline_stage import PipelineStage as PipelineStageModel
        stg = db.query(PipelineStageModel).filter(PipelineStageModel.key == payload.stage_key).first()
        if stg:
            if str(getattr(stg, "module", "")).upper() == "LEAD":
                if payload.status is None:
                    setattr(app, 'status', ApplicationStatus.LEAD)
            elif stg.status:
                setattr(app, 'status', stg.status)
    elif payload.status is not None and payload.status != ApplicationStatus.LEAD:
        lead_keys = ('new', 'contacted', 'interested', 'not-interested', 'not_interested', 'qualified')
        if not getattr(app, 'stage_key', None) or str(app.stage_key).lower() in lead_keys:
            setattr(app, 'stage_key', 'applications')

    for field, value in data.items():
        old_value = getattr(app, field)
        if old_value != value:
            # Get display values for relationships
            old_display = str(old_value) if old_value is not None else None
            new_display = str(value) if value is not None else None

            # Special handling for IDs / numbers / enums to show human-readable names
            if field == 'finance_company_id':
                fc_new = db.get(FinanceCompany, value) if value else None
                fc_old = db.get(FinanceCompany, old_value) if old_value else None
                new_display = fc_new.name if fc_new else (str(value) if value else 'None')
                old_display = fc_old.name if fc_old else (str(old_value) if old_value else 'None')
            elif field == 'vehicle_model_id':
                vm_new = db.get(VehicleModel, value) if value else None
                vm_old = db.get(VehicleModel, old_value) if old_value else None
                new_display = vm_new.name if vm_new else (str(value) if value else 'None')
                old_display = vm_old.name if vm_old else (str(old_value) if old_value else 'None')
                if vm_new and 'vehicle' not in data:
                    setattr(app, 'vehicle', vm_new.name)
                elif not value and 'vehicle' not in data:
                    setattr(app, 'vehicle', '')
            elif field == 'assigned_to':
                u_new = db.get(User, value) if value else None
                u_old = db.get(User, old_value) if old_value else None
                new_display = u_new.full_name if u_new else (str(value) if value else 'Unassigned')
                old_display = u_old.full_name if u_old else (str(old_value) if old_value else 'Unassigned')
            elif field in ('vehicle_price', 'down_payment', 'amount'):
                old_num = float(old_value) if old_value is not None else None
                new_num = float(value) if value is not None else None
                if old_num == new_num:
                    setattr(app, field, value)
                    continue
                old_display = f"₹{old_num:,.2f}" if old_num is not None else "₹0.00"
                new_display = f"₹{new_num:,.2f}" if new_num is not None else "₹0.00"
            else:
                old_display = str(old_value) if old_value is not None else ""
                new_display = str(value) if value is not None else ""

            db.add(
                ActivityLog(
                    application_id=app.id,
                    actor_id=user.id,
                    field_name=field_mapping.get(field, field),
                    old_value=old_display,
                    new_value=new_display,
                )
            )
        setattr(app, field, value)

    if "finance_company_id" in data:
        _sync_financier_custom_fields(db, app)

    touch_application(db, app)
    db.add(
        Activity(
            application_id=app.id,
            actor_id=user.id,
            action=f"Updated application {app.app_no}",
        )
    )
    db.commit()
    db.refresh(app)
    evaluate_automove_rules(db, app, user)
    return _to_out(app)


def _is_admin_user(db: Session, user: User) -> bool:
    from app.services.rbac_service import get_user_active_roles

    active_roles = get_user_active_roles(db, user)
    active_role_codes = {r.code.lower() for r in active_roles if r and r.code}
    if active_role_codes:
        return any(c in ("super_admin", "admin") for c in active_role_codes)
    return user.role == UserRole.ADMIN


@router.delete("/{app_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_application(
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "leads")),
):
    if not _is_admin_user(db, user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only admins can delete CRM records",
        )
    db.delete(app)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Custom Field Values & Document Verification Endpoints ---


@router.get("/{app_id}/custom-fields", response_model=list[CrmLeadCustomFieldValueOut])
def get_custom_field_values(
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    values = (
        db.query(CrmLeadCustomFieldValue)
        .filter(CrmLeadCustomFieldValue.application_id == app.id)
        .all()
    )
    return values


def _normalize_dependent_rules(dep: dict | None) -> tuple[bool, list[dict]]:
    if not dep or not isinstance(dep, dict):
        return False, []
    if dep.get("enabled") is False:
        return False, []
    explicit = [r for r in (dep.get("rules") or []) if isinstance(r, dict) and r.get("depends_on_field_id")]
    if explicit:
        return True, explicit
    if dep.get("depends_on_field_id"):
        return True, [dep]
    return False, []


def _resolve_option_equivalents(raw_val: str, parent_field: CrmTabField | None) -> set[str]:
    norm = raw_val.strip().lower()
    if not norm:
        return set()
    equivalents = {norm}
    if parent_field and getattr(parent_field, "options", None):
        for opt in parent_field.options or []:
            if not isinstance(opt, dict):
                continue
            ov = str(opt.get("value") or "").strip().lower()
            ol = str(opt.get("label") or "").strip().lower()
            if norm in (ov, ol):
                if ov:
                    equivalents.add(ov)
                if ol:
                    equivalents.add(ol)
    return equivalents


def _matches_conditional_rule(
    rule: dict,
    parent_field: CrmTabField | None,
    parent_val: str | None,
    has_file_meta: bool,
) -> bool:
    cond = (rule.get("condition") or "equals").lower().strip()
    raw_str = str(parent_val) if parent_val is not None else ""
    trimmed = raw_str.strip()
    is_filled = bool(has_file_meta or trimmed != "") if (parent_field and parent_field.field_type == "file") else (trimmed != "")

    if cond == "is_filled":
        return is_filled
    if cond == "is_empty":
        return not is_filled
    if cond in ("greater_than", "less_than"):
        if not trimmed:
            return False
        try:
            actual_num = float(trimmed)
            target_num = float(str(rule.get("value") or "").strip())
            return actual_num > target_num if cond == "greater_than" else actual_num < target_num
        except (TypeError, ValueError):
            return False

    targets: list[str] = []
    if isinstance(rule.get("values"), list) and rule["values"]:
        targets = [str(v or "") for v in rule["values"]]
    elif rule.get("value") is not None and str(rule.get("value")).strip() != "":
        targets = [str(rule["value"])]

    actual_eq = _resolve_option_equivalents(raw_str, parent_field)
    any_match = any(
        bool(actual_eq.intersection(_resolve_option_equivalents(t, parent_field)))
        for t in targets
    )
    if cond in ("equals", "in"):
        return trimmed == "" if not targets else any_match
    if cond in ("not_equals", "not_in"):
        return trimmed != "" if not targets else not any_match
    return False


def _evaluate_field_dependent_state(
    field_obj: CrmTabField,
    all_fields_by_id: dict[int, CrmTabField],
    effective_values: dict[int, tuple[str | None, dict | None]],
) -> tuple[bool, bool]:
    """Return (conditionally_hidden, conditionally_required) for a field based on dependent_rules."""
    enabled, rules = _normalize_dependent_rules(getattr(field_obj, "dependent_rules", None))
    if not enabled or not rules:
        return False, False

    show_rules = [r for r in rules if (r.get("action") or "show") in ("show", "show_and_require")]
    evaluated: list[tuple[dict, bool]] = []
    for r in rules:
        pid = r.get("depends_on_field_id")
        parent_field = all_fields_by_id.get(int(pid)) if pid is not None else None
        p_val, p_meta = effective_values.get(int(pid), (None, None)) if pid is not None else (None, None)
        if p_val is None and parent_field and parent_field.default_value is not None:
            p_val = parent_field.default_value
        evaluated.append((r, _matches_conditional_rule(r, parent_field, p_val, bool(p_meta))))

    cond_hidden = False
    if show_rules:
        if not any(m and (r.get("action") or "show") in ("show", "show_and_require") for r, m in evaluated):
            cond_hidden = True
    if any(m and r.get("action") == "hide" for r, m in evaluated):
        cond_hidden = True

    if cond_hidden:
        return True, False

    cond_required = any(m and r.get("action") in ("require", "show_and_require") for r, m in evaluated)
    return False, cond_required


@router.post("/{app_id}/custom-fields", response_model=list[CrmLeadCustomFieldValueOut])
def save_custom_field_values(
    payload: list[CrmLeadCustomFieldValueSave],
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    financier_scope_id = get_financier_company_scope(db, user)
    all_fields_by_id: dict[int, CrmTabField] = {
        f.id: f
        for f in db.query(CrmTabField).filter(CrmTabField.is_archived == False).all()
    }
    existing_rows_by_field_id: dict[int, CrmLeadCustomFieldValue] = {
        v.field_id: v
        for v in db.query(CrmLeadCustomFieldValue)
        .filter(CrmLeadCustomFieldValue.application_id == app.id)
        .all()
    }
    effective_values: dict[int, tuple[str | None, dict | None]] = {
        fid: (rec.value, rec.file_metadata)
        for fid, rec in existing_rows_by_field_id.items()
    }
    touched_tab_ids: set[int] = set()
    touched_field_ids: set[int] = set()
    for item in payload:
        f_obj = all_fields_by_id.get(item.field_id) or db.query(CrmTabField).filter(CrmTabField.id == item.field_id).first()
        if f_obj:
            all_fields_by_id[f_obj.id] = f_obj
            touched_tab_ids.add(f_obj.tab_id)
        touched_field_ids.add(item.field_id)
        prev_val, prev_meta = effective_values.get(item.field_id, (None, None))
        next_meta = (
            item.file_metadata
            if "file_metadata" in item.model_fields_set
            else prev_meta
        )
        effective_values[item.field_id] = (item.value, next_meta)

    hidden_field_ids: set[int] = set()
    for fid, f_obj in all_fields_by_id.items():
        if not getattr(f_obj, "dependent_rules", None):
            continue
        cond_hidden, cond_required = _evaluate_field_dependent_state(f_obj, all_fields_by_id, effective_values)
        if cond_hidden:
            hidden_field_ids.add(fid)
            effective_values[fid] = (None, None)
        elif cond_required and f_obj.tab_id in touched_tab_ids:
            eff_val, eff_meta = effective_values.get(fid, (None, None))
            has_value = bool(eff_meta) if f_obj.field_type == "file" else bool(str(eff_val or "").strip())
            if not has_value:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Field '{f_obj.label}' is mandatory for the selected condition",
                )

    saved_list = []
    for item in payload:
        field_obj = all_fields_by_id.get(item.field_id) or db.query(CrmTabField).filter(CrmTabField.id == item.field_id).first()
        item_value = None if item.field_id in hidden_field_ids else item.value
        item_file_meta = None if item.field_id in hidden_field_ids else item.file_metadata
        score = None
        breakdown = None
        if item_file_meta:
            fname = item_file_meta.get("file_name", "document")
            mtype = item_file_meta.get("mime_type", "")
            fsize = item_file_meta.get("file_size", 0)
            fpath = item_file_meta.get("file_path", "")
            flabel = field_obj.label if field_obj else fname
            score, breakdown = analyze_document_quality(fname, mtype, fsize, fpath, flabel)

        if _is_financier_tab_field(field_obj):
            raw_stripped = (item_value or "").strip()
            matched_fc = _resolve_finance_company_from_value(db, raw_stripped, field_obj)
            new_fc_id = matched_fc.id if matched_fc else (None if raw_stripped == "" else app.finance_company_id)
            if financier_scope_id is not None and new_fc_id != financier_scope_id:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Financier-assigned users cannot reassign the Financier of an Opportunity",
                )
            if new_fc_id != app.finance_company_id:
                fc_old = db.get(FinanceCompany, app.finance_company_id) if app.finance_company_id else None
                fc_new = db.get(FinanceCompany, new_fc_id) if new_fc_id else None
                db.add(
                    ActivityLog(
                        application_id=app.id,
                        actor_id=user.id,
                        field_name="Finance Company",
                        old_value=fc_old.name if fc_old else "None",
                        new_value=fc_new.name if fc_new else "None",
                    )
                )
                app.finance_company_id = new_fc_id

        existing = existing_rows_by_field_id.get(item.field_id)
        if existing:
            existing.value = item_value
            if item_file_meta is not None:
                existing.file_metadata = item_file_meta
                existing.quality_score = score
                existing.quality_analysis = breakdown
            elif item.field_id in hidden_field_ids or (
                "file_metadata" in item.model_fields_set and item.file_metadata is None
            ):
                existing.file_metadata = None
                existing.quality_score = None
                existing.quality_analysis = None
                existing.is_verified = False
            saved_list.append(existing)
        else:
            rec = CrmLeadCustomFieldValue(
                application_id=app.id,
                field_id=item.field_id,
                value=item_value,
                file_metadata=item_file_meta,
                quality_score=score,
                quality_analysis=breakdown,
                is_verified=False,
            )
            db.add(rec)
            saved_list.append(rec)

    # Also clear any cross-tab fields hidden by updated trigger values
    for hidden_fid in hidden_field_ids:
        if hidden_fid not in touched_field_ids:
            existing_cross = existing_rows_by_field_id.get(hidden_fid)
            if existing_cross:
                existing_cross.value = None
                existing_cross.file_metadata = None
                existing_cross.quality_score = None
                existing_cross.quality_analysis = None
                existing_cross.is_verified = False

    touch_application(db, app)
    db.commit()
    for item in saved_list:
        db.refresh(item)
    evaluate_automove_rules(db, app, user)
    return saved_list


def _sanitize_archive_part(value: str | None, fallback: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\r\n\t]+', "_", (value or "").strip()).strip(" .")
    return cleaned or fallback


def _extract_uploaded_file_bytes(file_path: str | None) -> bytes | None:
    """Decode uploaded custom field or document content from Data URL or local /uploads storage."""
    if not file_path or not isinstance(file_path, str):
        return None
    raw_path = file_path.strip()
    if not raw_path:
        return None

    if raw_path.startswith("data:"):
        try:
            b64_part = raw_path.split(",", 1)[1] if "," in raw_path else raw_path
            return base64.b64decode(b64_part.strip())
        except Exception as exc:
            logger.warning(f"Failed to decode base64 document data URL: {exc}")
            return None

    uploads_dir = Path(__file__).resolve().parents[3] / "uploads"
    rel_str = raw_path.lstrip("/")
    if rel_str.startswith("uploads/"):
        rel_str = rel_str[len("uploads/"):]
    try:
        candidate = (uploads_dir / rel_str).resolve()
        if candidate.is_relative_to(uploads_dir.resolve()) and candidate.is_file():
            return candidate.read_bytes()
    except Exception as exc:
        logger.warning(f"Failed to read uploaded file path {raw_path}: {exc}")
    return None


@router.get("/{app_id}/documents/download-zip")
def download_all_documents_zip(
    tab_id: int | None = Query(None, description="Optional CRM tab ID to scope custom field files"),
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
):
    """Package all uploaded documents (including dynamically added custom file fields) into a ZIP named after the customer."""
    q = (
        db.query(CrmLeadCustomFieldValue, CrmTabField, CrmTab)
        .join(CrmTabField, CrmLeadCustomFieldValue.field_id == CrmTabField.id)
        .outerjoin(CrmTab, CrmTabField.tab_id == CrmTab.id)
        .filter(
            CrmLeadCustomFieldValue.application_id == app.id,
            CrmTabField.is_archived == False,
            CrmLeadCustomFieldValue.file_metadata.isnot(None),
        )
    )
    if tab_id is not None:
        q = q.filter(CrmTabField.tab_id == tab_id)

    rows = q.order_by(CrmTab.display_order.asc(), CrmTabField.display_order.asc(), CrmLeadCustomFieldValue.id.asc()).all()

    file_entries: list[tuple[str, bytes]] = []
    used_names: set[str] = set()

    def _unique_entry_name(preferred: str) -> str:
        if preferred not in used_names:
            used_names.add(preferred)
            return preferred
        stem, dot, ext = preferred.rpartition(".")
        if not dot:
            stem, ext = preferred, ""
        else:
            ext = f".{ext}"
        idx = 2
        while f"{stem} ({idx}){ext}" in used_names:
            idx += 1
        final_name = f"{stem} ({idx}){ext}"
        used_names.add(final_name)
        return final_name

    for val, field_obj, _tab_obj in rows:
        meta = val.file_metadata or {}
        raw_bytes = _extract_uploaded_file_bytes(meta.get("file_path"))
        if raw_bytes is None:
            continue

        orig_name = _sanitize_archive_part(meta.get("file_name"), "document")
        if "." not in orig_name and meta.get("mime_type"):
            guessed_ext = mimetypes.guess_extension(str(meta.get("mime_type")).split(";")[0].strip())
            if guessed_ext:
                orig_name = f"{orig_name}{guessed_ext}"

        field_label = _sanitize_archive_part(field_obj.label or field_obj.name, "Document")
        entry_name = _unique_entry_name(f"{field_label} - {orig_name}")
        file_entries.append((entry_name, raw_bytes))

    # Also include any legacy Document records referencing files in uploads storage
    if tab_id is None:
        legacy_docs = (
            db.query(Document)
            .filter(Document.application_id == app.id, Document.file_key.isnot(None))
            .order_by(Document.id.asc())
            .all()
        )
        for doc in legacy_docs:
            raw_bytes = _extract_uploaded_file_bytes(doc.file_key)
            if raw_bytes is None:
                continue
            orig_name = _sanitize_archive_part(Path(str(doc.file_key)).name, "document")
            doc_label = _sanitize_archive_part(doc.doc_type, "Document")
            entry_name = _unique_entry_name(f"{doc_label} - {orig_name}")
            file_entries.append((entry_name, raw_bytes))

    if not file_entries:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No uploaded documents found for this customer",
        )

    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for entry_name, content_bytes in file_entries:
            zf.writestr(entry_name, content_bytes)

    customer_filename_base = _sanitize_archive_part(app.customer_name, app.app_no or f"customer_{app.id}")
    zip_filename = f"{customer_filename_base}.zip"
    ascii_fallback = re.sub(r"[^\x20-\x7E]", "_", zip_filename) or f"{app.app_no or app.id}.zip"
    encoded_utf8 = quote(zip_filename)

    return Response(
        content=zip_buf.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{ascii_fallback}"; filename*=UTF-8\'\'{encoded_utf8}',
            "Access-Control-Expose-Headers": "Content-Disposition",
        },
    )


@router.get("/{app_id}/verification-documents", response_model=list[VerificationDocumentOut])
def get_verification_documents(
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
):
    values = (
        db.query(CrmLeadCustomFieldValue)
        .join(CrmTabField, CrmLeadCustomFieldValue.field_id == CrmTabField.id)
        .filter(
            CrmLeadCustomFieldValue.application_id == app.id,
            CrmTabField.is_archived == False,
            CrmTabField.field_type == "file",
        )
        .all()
    )

    res = []
    for val in values:
        if not val.file_metadata:
            continue
        meta = val.file_metadata
        score, breakdown = analyze_document_quality(
            meta.get("file_name", "document"),
            meta.get("mime_type"),
            meta.get("file_size"),
            meta.get("file_path"),
            val.field.label if val.field else "Document",
        )
        val.quality_score = score
        val.quality_analysis = breakdown
        db.commit()

        vname = None
        if val.verified_by:
            vname = val.verified_by.full_name or val.verified_by.email

        res.append(
            VerificationDocumentOut(
                id=val.id,
                application_id=val.application_id,
                field_id=val.field_id,
                field_name=val.field.name if val.field else "file",
                field_label=val.field.label if val.field else "Document",
                file_name=meta.get("file_name", "Document"),
                file_path=meta.get("file_path", ""),
                file_size=meta.get("file_size"),
                mime_type=meta.get("mime_type"),
                uploaded_at=val.updated_at or val.created_at,
                quality_score=val.quality_score,
                quality_analysis=val.quality_analysis,
                is_verified=val.is_verified,
                verified_by_id=val.verified_by_id,
                verified_by_name=vname,
                verified_at=val.verified_at,
            )
        )

    return res


@router.post("/{app_id}/verification-documents/{value_id}/toggle-verify", response_model=VerificationDocumentOut)
def toggle_document_verification(
    value_id: int,
    payload: ToggleVerificationInput,
    app: Application = Depends(require_application_access),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rec = (
        db.query(CrmLeadCustomFieldValue)
        .filter(
            CrmLeadCustomFieldValue.id == value_id,
            CrmLeadCustomFieldValue.application_id == app.id,
        )
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Document verification record not found")

    prev_status = "Verified (ON)" if rec.is_verified else "Pending Verification (OFF)"
    new_status = "Verified (ON)" if payload.is_verified else "Pending Verification (OFF)"

    rec.is_verified = payload.is_verified
    rec.verified_by_id = user.id if payload.is_verified else None
    rec.verified_at = datetime.now(timezone.utc) if payload.is_verified else None

    # Audit Trail (ActivityLog entry)
    field_label = rec.field.label if rec.field else "Document"
    audit_entry = ActivityLog(
        application_id=app.id,
        actor_id=user.id,
        field_name=f"Document Verification: {field_label}",
        old_value=prev_status,
        new_value=f"{new_status} by {user.full_name}",
    )
    db.add(audit_entry)
    touch_application(db, app)
    db.commit()
    db.refresh(rec)
    evaluate_automove_rules(db, app, user)

    meta = rec.file_metadata or {}
    vname = user.full_name if rec.is_verified else None

    return VerificationDocumentOut(
        id=rec.id,
        application_id=rec.application_id,
        field_id=rec.field_id,
        field_name=rec.field.name if rec.field else "file",
        field_label=rec.field.label if rec.field else "Document",
        file_name=meta.get("file_name", "Document"),
        file_path=meta.get("file_path", ""),
        file_size=meta.get("file_size"),
        mime_type=meta.get("mime_type"),
        uploaded_at=rec.updated_at or rec.created_at,
        quality_score=rec.quality_score,
        quality_analysis=rec.quality_analysis,
        is_verified=rec.is_verified,
        verified_by_id=rec.verified_by_id,
        verified_by_name=vname,
        verified_at=rec.verified_at,
    )


@router.post("/bulk/assign", status_code=status.HTTP_200_OK)
def bulk_assign_leads(
    payload: "BulkAssignRequest",
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "leads")),
):
    """Bulk assign multiple leads to a user."""
    from app.schemas.application import BulkAssignRequest

    if get_financier_company_scope(db, user) is not None:
        raise HTTPException(status_code=403, detail="Financier-assigned users cannot bulk assign leads")

    applications = (
        db.query(Application)
        .filter(
            Application.id.in_(payload.application_ids),
            Application.status == ApplicationStatus.LEAD,
        )
        .all()
    )

    if not applications:
        raise HTTPException(status_code=404, detail="No leads found with provided IDs")

    for app in applications:
        old_assigned = app.assigned_to
        app.assigned_to = payload.assigned_to
        app.updated_at = datetime.now(timezone.utc)

        ActivityLog.create(
            db,
            application_id=app.id,
            actor_id=user.id,
            field_name="assigned_to",
            old_value=str(old_assigned) if old_assigned else None,
            new_value=str(payload.assigned_to),
        )

    db.commit()
    return {"message": f"Successfully assigned {len(applications)} leads", "count": len(applications)}


@router.post("/bulk/status", status_code=status.HTTP_200_OK)
def bulk_change_status(
    payload: "BulkStatusChangeRequest",
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("edit", "leads")),
):
    """Bulk change status of multiple leads."""
    from app.schemas.application import BulkStatusChangeRequest

    if get_financier_company_scope(db, user) is not None:
        raise HTTPException(status_code=403, detail="Financier-assigned users cannot bulk modify leads")

    applications = (
        db.query(Application)
        .filter(
            Application.id.in_(payload.application_ids),
            Application.status == ApplicationStatus.LEAD,
        )
        .all()
    )

    if not applications:
        raise HTTPException(status_code=404, detail="No leads found with provided IDs")

    for app in applications:
        old_status = app.status
        app.status = payload.status
        app.updated_at = datetime.now(timezone.utc)

        ActivityLog.create(
            db,
            application_id=app.id,
            actor_id=user.id,
            field_name="status",
            old_value=old_status.value,
            new_value=payload.status.value,
        )

    db.commit()
    return {"message": f"Successfully updated status for {len(applications)} leads", "count": len(applications)}


@router.post("/bulk/delete", status_code=status.HTTP_200_OK)
def bulk_delete_leads(
    payload: "BulkDeleteRequest",
    db: Session = Depends(get_db),
    user: User = Depends(require_permission("delete", "leads")),
):
    """Bulk delete multiple leads."""
    from app.schemas.application import BulkDeleteRequest

    if not _is_admin_user(db, user):
        raise HTTPException(status_code=403, detail="Only admins can delete leads")

    applications = (
        db.query(Application)
        .filter(
            Application.id.in_(payload.application_ids),
            Application.status == ApplicationStatus.LEAD,
        )
        .all()
    )

    if not applications:
        raise HTTPException(status_code=404, detail="No leads found with provided IDs")

    deleted_count = 0
    for app in applications:
        try:
            db.delete(app)
            deleted_count += 1
        except Exception as e:
            logger.error(f"Error deleting application {app.id}: {e}")

    db.commit()
    return {"message": f"Successfully deleted {deleted_count} leads", "count": deleted_count}


@router.post("/bulk/customer-status", status_code=status.HTTP_200_OK)
def bulk_change_customer_status(
    payload: "BulkCustomerStatusRequest",
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Bulk update customer_status for multiple CRM records (Leads / Customers)."""
    from app.services.rbac_service import can_user

    if get_financier_company_scope(db, user) is not None:
        raise HTTPException(
            status_code=403,
            detail="Financier-assigned users cannot bulk modify records",
        )

    applications = (
        db.query(Application)
        .filter(Application.id.in_(payload.application_ids))
        .all()
    )
    if not applications:
        raise HTTPException(status_code=404, detail="No records found with provided IDs")

    is_admin = _is_admin_user(db, user)
    editable_apps = [
        app
        for app in applications
        if is_admin or can_user(db, user, "edit", get_application_resource(app, db), app)
    ]
    if not editable_apps:
        raise HTTPException(
            status_code=403,
            detail="You do not have permission to edit the selected records",
        )

    normalized_status = (payload.customer_status or "").strip() or None
    now = datetime.now(timezone.utc)
    updated_count = 0

    for app in editable_apps:
        old_val = getattr(app, "customer_status", None)
        if old_val != normalized_status:
            app.customer_status = normalized_status
            app.updated_at = now
            db.add(
                ActivityLog(
                    application_id=app.id,
                    actor_id=user.id,
                    field_name="Customer Status",
                    old_value=old_val or "",
                    new_value=normalized_status or "",
                )
            )
            updated_count += 1

    db.commit()
    for app in editable_apps:
        evaluate_automove_rules(db, app, user)
    return {
        "message": f"Successfully updated Customer Status for {updated_count} record(s)",
        "count": updated_count,
    }