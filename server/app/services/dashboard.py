from datetime import timedelta
from datetime import date as date_type

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import (
    Activity,
    Application,
    ApplicationStatus,
    Delivery,
    DeliveryStatus,
    Disbursement,
    DisbursementStatus,
    DocStatus,
    Document,
    FinanceCompany,
    FinanceStatus,
    FinanceSubmission,
    Notification,
    PlannedActivity,
    User,
    Verification,
    VerificationStatus,
)
from app.models import (
    PipelineStage as PipelineStageModel,
)
from app.schemas.dashboard import (
    ActivityOut,
    AttentionItem,
    FinanceCompanyOut,
    KpiValue,
    NavCounts,
    PipelineStage,
    RecentApplication,
    WaitingItem,
)
from app.core.deps import active_opportunity_filter, get_financier_company_scope
from app.services.aging import (
    aging_tone,
    db_now,
    duration_between,
    format_aging,
    format_attention,
    format_wait,
    utcnow,
)

PIPELINE = [
    (ApplicationStatus.LEAD, "leads", "Leads", "{n} new leads captured this month"),
    (ApplicationStatus.APPLICATION, "applications", "Applications", "{n} converted to applications"),
    (ApplicationStatus.VERIFICATION, "verification", "Verification", "{n} awaiting document verification"),
    (ApplicationStatus.FINANCE, "finance", "Finance", "{n} with finance companies"),
    (ApplicationStatus.QUERY, "query", "Query", "{n} need customer action on queries"),
    (ApplicationStatus.SANCTIONED, "sanctioned", "Sanctioned", "{n} sanctioned & ready for delivery"),
    (ApplicationStatus.DELIVERY, "delivery", "Delivery", "{n} deliveries in progress"),
    (ApplicationStatus.DISBURSEMENT, "disburse", "Disburse", "{n} awaiting UTR after delivery"),
    (ApplicationStatus.COMPLETED, "completed", "Completed", "{n} fully completed this quarter"),
]

DEFAULT_TIPS = {key: tpl for _status, key, _label, tpl in PIPELINE}

RECENT_WINDOW = 50
RECENT_PAGE_SIZE = 6


def _apply_financier_app_filter(query, financier_id: int | None):
    if financier_id is None:
        return query
    return query.filter((Application.finance_company_id == financier_id) & active_opportunity_filter())


def _status_counts(db: Session, financier_id: int | None = None) -> dict[ApplicationStatus, int]:
    q = _apply_financier_app_filter(db.query(Application.status, func.count(Application.id)), financier_id)
    rows = q.group_by(Application.status).all()
    return {status: count for status, count in rows}


STATUS_KEY_MAP = {
    "new": ApplicationStatus.LEAD,
    "leads": ApplicationStatus.LEAD,
    "new lead": ApplicationStatus.LEAD,
    "applications": ApplicationStatus.APPLICATION,
    "document upload": ApplicationStatus.APPLICATION,
    "verification": ApplicationStatus.VERIFICATION,
    "document verification": ApplicationStatus.VERIFICATION,
    "finance": ApplicationStatus.FINANCE,
    "final submission": ApplicationStatus.FINANCE,
    "query": ApplicationStatus.QUERY,
    "finance approval": ApplicationStatus.QUERY,
    "sanctioned": ApplicationStatus.SANCTIONED,
    "loan sanctioned": ApplicationStatus.SANCTIONED,
    "delivery": ApplicationStatus.DELIVERY,
    "disburse": ApplicationStatus.DISBURSEMENT,
    "disbursement": ApplicationStatus.DISBURSEMENT,
    "completed": ApplicationStatus.COMPLETED,
}


def _build_pipeline(db: Session, counts: dict[ApplicationStatus, int]) -> list[PipelineStage]:
    configured = (
        db.query(PipelineStageModel)
        .filter(PipelineStageModel.enabled.is_(True))
        .order_by(PipelineStageModel.order_index.asc(), PipelineStageModel.id.asc())
        .all()
    )

    stages = []
    if configured:
        for s in configured:
            s_key = s.key or "stage"
            s_label = s.label or s_key
            st = s.status or STATUS_KEY_MAP.get(s_key.lower()) or STATUS_KEY_MAP.get(s_label.lower())
            count = counts.get(st, 0) if st else 0
            tip_tmpl = DEFAULT_TIPS.get(s_key, "{n} applications in this stage")
            try:
                tip = tip_tmpl.format(n=count)
            except Exception:
                tip = f"{count} applications in this stage"
            color = getattr(s, "color", None)
            stages.append(
                PipelineStage(key=s_key, status=st, count=count, tip=tip, label=s_label, color=color)
            )
    else:
        for status, key, label, _tip in PIPELINE:
            count = counts.get(status, 0)
            tip_tmpl = DEFAULT_TIPS.get(key, "{n} applications in this stage")
            try:
                tip = tip_tmpl.format(n=count)
            except Exception:
                tip = f"{count} applications in this stage"
            stages.append(
                PipelineStage(key=key, status=status, count=count, tip=tip, label=label, color=None)
            )
    return stages


def _build_kpis(db: Session, counts: dict[ApplicationStatus, int], financier_id: int | None = None) -> dict:
    total = _apply_financier_app_filter(db.query(func.count(Application.id)), financier_id).scalar() or 0
    doc_q = db.query(func.count(Document.id)).filter(Document.status == DocStatus.PENDING)
    if financier_id is not None:
        doc_q = _apply_financier_app_filter(doc_q.join(Application, Document.application_id == Application.id), financier_id)
    doc_pending = doc_q.scalar() or 0

    verif_q = db.query(func.count(Verification.id)).filter(Verification.status == VerificationStatus.PENDING)
    if financier_id is not None:
        verif_q = _apply_financier_app_filter(verif_q.join(Application, Verification.application_id == Application.id), financier_id)
    verif_pending = verif_q.scalar() or 0

    today_start = db_now().replace(hour=0, minute=0, second=0, microsecond=0)
    created_today = (
        _apply_financier_app_filter(
            db.query(func.count(Application.id)).filter(Application.created_at >= today_start),
            financier_id,
        ).scalar()
        or 0
    )
    return {
        "total_applications": KpiValue(value=total, sub=f"↑ {created_today} today"),
        "doc_pending": KpiValue(value=doc_pending, sub="Awaiting upload"),
        "verification_pending": KpiValue(value=verif_pending, sub="In queue"),
        "finance_query": KpiValue(value=counts.get(ApplicationStatus.QUERY, 0), sub="Action required"),
        "sanctioned": KpiValue(value=counts.get(ApplicationStatus.SANCTIONED, 0), sub="Ready to deliver"),
        "disbursement": KpiValue(
            value=counts.get(ApplicationStatus.DISBURSEMENT, 0), sub="Pending UTR"
        ),
    }


def _attention_candidates(db: Session, financier_id: int | None = None) -> list[dict]:
    now = utcnow()
    items: list[dict] = []

    query_apps = (
        _apply_financier_app_filter(
            db.query(Application, FinanceSubmission)
            .join(FinanceSubmission, FinanceSubmission.application_id == Application.id)
            .filter(
                Application.status == ApplicationStatus.QUERY,
                FinanceSubmission.status == FinanceStatus.QUERY,
                FinanceSubmission.query_note.isnot(None),
            ),
            financier_id,
        )
        .order_by(Application.updated_at.desc())
        .limit(20)
        .all()
    )
    for app, sub in query_apps:
        wait = duration_between(sub.submitted_at, now)
        action = "upload_now" if "Bank" in (sub.query_note or "") else "open_application"
        urgent = action in ("upload_now",)
        items.append(
            {
                "id": app.id,
                "app_no": app.app_no,
                "customer_name": app.customer_name,
                "issue": sub.query_note or "Query raised by finance",
                "wait_label": format_attention(wait),
                "urgent": urgent,
                "action": action,
                "sort": app.app_no,
            }
        )

    disb_apps = (
        _apply_financier_app_filter(
            db.query(Application, Disbursement)
            .join(Disbursement, Disbursement.application_id == Application.id)
            .filter(
                Application.status == ApplicationStatus.DISBURSEMENT,
                Disbursement.status == DisbursementStatus.PENDING_UTR,
            ),
            financier_id,
        )
        .order_by(Application.updated_at.desc())
        .limit(20)
        .all()
    )
    for app, disb in disb_apps:
        wait = duration_between(disb.created_at, now)
        if wait.total_seconds() < 24 * 3600:
            continue
        items.append(
            {
                "id": app.id,
                "app_no": app.app_no,
                "customer_name": app.customer_name,
                "issue": disb.notes
                or "Disbursement pending — UTR entry required",
                "wait_label": format_attention(wait),
                "urgent": True,
                "action": "enter_utr",
                "sort": app.app_no,
            }
        )
    return items


def _waiting_candidates(db: Session, financier_id: int | None = None) -> list[dict]:
    now = utcnow()
    items: list[dict] = []

    fin_apps = (
        _apply_financier_app_filter(
            db.query(Application, FinanceSubmission)
            .options(joinedload(Application.finance_company))
            .join(FinanceSubmission, FinanceSubmission.application_id == Application.id)
            .filter(
                Application.status == ApplicationStatus.FINANCE,
                FinanceSubmission.status == FinanceStatus.PROCESSING,
            ),
            financier_id,
        )
        .order_by(Application.updated_at.desc())
        .limit(20)
        .all()
    )
    for app, sub in fin_apps:
        wait = duration_between(sub.submitted_at, now)
        company_name = sub.company.name if sub.company else "Finance"
        items.append(
            {
                "id": app.id,
                "app_no": app.app_no,
                "customer_name": app.customer_name,
                "who": f"Finance Processing · {company_name}",
                "wait_label": format_wait(wait),
                "hot": wait.total_seconds() >= 48 * 3600,
                "sort": app.app_no,
            }
        )

    verif_apps = (
        _apply_financier_app_filter(
            db.query(Application)
            .options(
                selectinload(Application.verifications),
                selectinload(Application.documents),
            )
            .filter(Application.status == ApplicationStatus.VERIFICATION),
            financier_id,
        )
        .order_by(Application.updated_at.desc())
        .limit(20)
        .all()
    )
    for app in verif_apps:
        pending_verif = [v for v in app.verifications if v.status == VerificationStatus.PENDING]
        pending_doc = [d for d in app.documents if d.status == DocStatus.PENDING]
        if pending_verif:
            wait = duration_between(pending_verif[0].created_at, now)
            who = "Verification · Finance Officer"
        elif pending_doc:
            wait = duration_between(pending_doc[0].created_at, now)
            who = "Document Upload · Customer"
        else:
            continue
        items.append(
            {
                "id": app.id,
                "app_no": app.app_no,
                "customer_name": app.customer_name,
                "who": who,
                "wait_label": format_wait(wait),
                "hot": wait.total_seconds() >= 48 * 3600,
                "sort": app.app_no,
            }
        )
    return items


def _build_finance_companies(db: Session, financier_id: int | None = None) -> list[FinanceCompanyOut]:
    q = db.query(FinanceCompany)
    if financier_id is not None:
        q = q.filter(FinanceCompany.id == financier_id)
    companies = q.all()
    max_approved = max((c.approved for c in companies), default=1) or 1
    out = []
    for c in companies:
        bar_pct = min(100, round(c.approved / max_approved * 100))
        out.append(
            FinanceCompanyOut(
                id=c.id,
                name=c.name,
                total_apps=c.total_apps,
                approved=c.approved,
                rejected=c.rejected,
                avg_time_days=float(c.avg_time_days or 0),
                bar_pct=bar_pct,
            )
        )
    return out


def _build_activities(db: Session, limit: int = 5, financier_id: int | None = None) -> list[ActivityOut]:
    q = db.query(Activity)
    if financier_id is not None:
        q = _apply_financier_app_filter(
            q.join(Application, Activity.application_id == Application.id),
            financier_id,
        )
    rows = q.order_by(Activity.created_at.desc()).limit(limit).all()
    out = []
    for act in rows:
        actor_name = act.actor.full_name if act.actor else "System"
        out.append(
            ActivityOut(
                id=act.id,
                app_no=act.application.app_no if act.application else None,
                actor_name=actor_name,
                action=act.action,
                created_at=act.created_at,
            )
        )
    return out


def _build_nav_counts(
    db: Session, user: User, counts: dict[ApplicationStatus, int], financier_id: int | None = None
) -> NavCounts:
    thirty_days = db_now() - timedelta(days=30)
    configured = (
        db.query(PipelineStageModel)
        .filter(PipelineStageModel.enabled.is_(True))
        .order_by(PipelineStageModel.order_index.asc(), PipelineStageModel.id.asc())
        .all()
    )
    lead_unassigned = (
        0
        if financier_id is not None
        else (
            db.query(func.count(Application.id))
            .filter(
                Application.status == ApplicationStatus.LEAD,
                Application.assigned_to.is_(None),
            )
            .scalar()
            or 0
        )
    )
    applications_badge = (
        _apply_financier_app_filter(
            db.query(func.count(Application.id)).filter(Application.created_at >= thirty_days),
            financier_id,
        ).scalar()
        or 0
    )
    doc_q = db.query(func.count(Document.id)).filter(Document.status == DocStatus.PENDING)
    if financier_id is not None:
        doc_q = _apply_financier_app_filter(doc_q.join(Application, Document.application_id == Application.id), financier_id)
    doc_pending = doc_q.scalar() or 0

    verif_q = db.query(func.count(Verification.id)).filter(Verification.status == VerificationStatus.PENDING)
    if financier_id is not None:
        verif_q = _apply_financier_app_filter(verif_q.join(Application, Verification.application_id == Application.id), financier_id)
    verif_pending = verif_q.scalar() or 0

    finance = (
        _apply_financier_app_filter(
            db.query(func.count(Application.id)).filter(Application.status == ApplicationStatus.QUERY),
            financier_id,
        ).scalar()
        or 0
    )
    deliv_q = db.query(func.count(Delivery.id)).filter(Delivery.status == DeliveryStatus.PENDING)
    if financier_id is not None:
        deliv_q = _apply_financier_app_filter(deliv_q.join(Application, Delivery.application_id == Application.id), financier_id)
    delivery = deliv_q.scalar() or 0

    disb_q = db.query(func.count(Disbursement.id)).filter(Disbursement.status == DisbursementStatus.PENDING_UTR)
    if financier_id is not None:
        disb_q = _apply_financier_app_filter(disb_q.join(Application, Disbursement.application_id == Application.id), financier_id)
    disbursement = disb_q.scalar() or 0
    # Count unread notifications + planned activities due today/overdue
    today = date_type.today()
    notifications = (
        db.query(func.count(Notification.id))
        .filter(Notification.user_id == user.id, Notification.read_at.is_(None))
        .scalar()
        or 0
    )
    planned_due = (
        db.query(func.count(PlannedActivity.id))
        .filter(
            PlannedActivity.assigned_to == user.id,
            PlannedActivity.status == "PLANNED",
            PlannedActivity.due_date.isnot(None),
            PlannedActivity.due_date <= today,
        )
        .scalar()
        or 0
    )
    return NavCounts(
        leads=lead_unassigned,
        applications=applications_badge,
        documents=doc_pending,
        verification=verif_pending,
        finance=finance,
        delivery=delivery,
        disbursement=disbursement,
        notifications=notifications + planned_due,
        stages={s.key: counts.get(s.status, 0) for s in configured if s.status},
    )


def get_dashboard(db: Session, user: User) -> dict:
    financier_id = get_financier_company_scope(db, user)
    counts = _status_counts(db, financier_id)

    recent = (
        _apply_financier_app_filter(
            db.query(Application).filter(Application.status != ApplicationStatus.LEAD),
            financier_id,
        )
        .order_by(Application.created_at.desc())
        .limit(RECENT_WINDOW)
        .all()
    )
    recent_total = len(recent)
    mine_total = sum(1 for a in recent if a.assigned_to == user.id)

    attention = sorted(_attention_candidates(db, financier_id), key=lambda i: i["sort"], reverse=True)
    waiting = sorted(_waiting_candidates(db, financier_id), key=lambda i: i["sort"], reverse=True)

    tab_counts = {
        "all": recent_total,
        "mine": mine_total,
        "pending": len(attention),
    }

    return {
        "kpis": _build_kpis(db, counts, financier_id),
        "pipeline": _build_pipeline(db, counts),
        "recent_applications": [
            RecentApplication(
                id=a.id,
                app_no=a.app_no,
                customer_name=a.customer_name or "",
                customer_phone=a.customer_phone or "",
                vehicle=a.vehicle or "",
                amount=float(a.amount) if a.amount is not None else 0.0,
                status=a.status,
                aging_label=format_aging(duration_between(a.updated_at)),
                aging_tone=aging_tone(duration_between(a.updated_at)),
            )
            for a in recent[:RECENT_PAGE_SIZE]
        ],
        "recent_total": recent_total,
        "tab_counts": tab_counts,
        "needs_attention": [
            AttentionItem(**{k: (v if v is not None else "") for k, v in i.items() if k != "sort"})
            for i in attention[:3]
        ],
        "needs_attention_total": len(attention),
        "waiting_on": [
            WaitingItem(**{k: (v if v is not None else "") for k, v in i.items() if k != "sort"})
            for i in waiting[:3]
        ],
        "waiting_on_total": len(waiting),
        "finance_companies": _build_finance_companies(db, financier_id),
        "activities": _build_activities(db, financier_id=financier_id),
        "nav_counts": _build_nav_counts(db, user, counts, financier_id),
    }
