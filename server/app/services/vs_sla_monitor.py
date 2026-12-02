"""SLA & >48h downtime monitoring engine for the Konwert Vehicle Service workflow."""

from __future__ import annotations

import asyncio
from datetime import timedelta

from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.models.vs_breakdown_workflow import (
    VSBreakdownRequest,
    VSDiagnosticSOPRun,
    VSDowntimeSupportReview,
    VSFailedPartReturn,
    VSJobCardFIR,
    VSOEMEscalation,
    VSOEMInspection,
    VSPartDispatch,
    VSRCA8DAction,
    VSTechnicalApproval,
    VSWarrantyAssessment,
    VSWorkflowSLAAlert,
)
from app.services.vs_workflow_service import (
    ensure_aware,
    get_or_create_settings,
    notify_active_service_team,
    now_utc,
)


def _emit_alert_once(
    db: Session,
    *,
    alert_key: str,
    complaint_id: int | None,
    breakdown_request_id: int | None,
    stage: str,
    level: str,
    message: str,
    preferred_users: list[int] | None = None,
) -> VSWorkflowSLAAlert | None:
    existing = (
        db.query(VSWorkflowSLAAlert)
        .filter(VSWorkflowSLAAlert.alert_key == alert_key)
        .first()
    )
    if existing is not None:
        return None
    alert = VSWorkflowSLAAlert(
        complaint_id=complaint_id,
        breakdown_request_id=breakdown_request_id,
        alert_key=alert_key,
        stage=stage,
        level=level,
        message=message,
    )
    db.add(alert)
    db.flush()
    notify_active_service_team(
        db,
        message,
        preferred_user_ids=preferred_users,
        title=f"Service SLA: {level.replace('_', ' ').title()}",
    )
    return alert


def evaluate_vs_slas(db: Session) -> list[VSWorkflowSLAAlert]:
    """Evaluate active breakdowns, FIRs, diagnoses, OEM RCAs, approvals, dispatches, >48h downtime, and quality SLAs."""
    now = now_utc()
    settings = get_or_create_settings(db)
    created: list[VSWorkflowSLAAlert] = []

    active_requests = (
        db.query(VSBreakdownRequest)
        .filter(VSBreakdownRequest.is_closed.is_(False))
        .all()
    )

    for br in active_requests:
        cid = br.complaint_id
        preferred = [u for u in (br.assigned_advisor_id, br.current_owner_id) if u]

        # 1. Pre-FIR response timer check (when no FIR created yet)
        if cid is None:
            center_due = ensure_aware(br.response_timer_started_at) + timedelta(
                minutes=settings.center_fir_target_minutes
            )
            if now >= center_due:
                a = _emit_alert_once(
                    db,
                    alert_key=f"br:{br.id}:PRE_FIR:BREACHED",
                    complaint_id=None,
                    breakdown_request_id=br.id,
                    stage="BREAKDOWN_RECEIVED",
                    level="BREACHED",
                    message=f"Breakdown {br.request_no} awaiting FIR & Job Card beyond {settings.center_fir_target_minutes}m.",
                    preferred_users=preferred,
                )
                if a:
                    created.append(a)
            elif (center_due - now).total_seconds() <= 600:
                a = _emit_alert_once(
                    db,
                    alert_key=f"br:{br.id}:PRE_FIR:AT_RISK",
                    complaint_id=None,
                    breakdown_request_id=br.id,
                    stage="BREAKDOWN_RECEIVED",
                    level="AT_RISK",
                    message=f"Breakdown {br.request_no} FIR target is at risk.",
                    preferred_users=preferred,
                )
                if a:
                    created.append(a)

        # 2. >48h Downtime Support Review trigger
        downtime_hours = (now - ensure_aware(br.downtime_started_at)).total_seconds() / 3600.0
        if downtime_hours > float(settings.downtime_review_hours or 48) and cid is not None:
            existing_rev = (
                db.query(VSDowntimeSupportReview)
                .filter(VSDowntimeSupportReview.complaint_id == cid)
                .first()
            )
            if existing_rev is None:
                db.add(
                    VSDowntimeSupportReview(
                        complaint_id=cid,
                        triggered_at=now,
                        next_customer_update_due_at=now + timedelta(hours=24),
                        status="OPEN",
                    )
                )
                db.flush()
            a = _emit_alert_once(
                db,
                alert_key=f"br:{br.id}:DOWNTIME_48H",
                complaint_id=cid,
                breakdown_request_id=br.id,
                stage="DOWNTIME_SUPPORT_REVIEW",
                level="DOWNTIME_48H",
                message=f"Vehicle downtime exceeded {settings.downtime_review_hours}h for {br.request_no}. Priority support review triggered.",
                preferred_users=preferred,
            )
            if a:
                created.append(a)

        if br.sla_paused or cid is None:
            continue

        # 3. FIR SLA
        fir = db.query(VSJobCardFIR).filter(VSJobCardFIR.complaint_id == cid).first()
        if fir and fir.completed_at is None:
            due = ensure_aware(fir.target_due_at)
            if now > due:
                fir.sla_status = "BREACHED"
                a = _emit_alert_once(
                    db,
                    alert_key=f"fir:{fir.id}:BREACHED",
                    complaint_id=cid,
                    breakdown_request_id=br.id,
                    stage="FIR_AND_JOB_CARD",
                    level="BREACHED",
                    message=f"FIR ({fir.service_mode}) missed target for {br.request_no}.",
                    preferred_users=preferred + ([fir.technician_id] if fir.technician_id else []),
                )
                if a:
                    created.append(a)
            elif (due - now).total_seconds() <= 600:
                fir.sla_status = "AT_RISK"
                a = _emit_alert_once(
                    db,
                    alert_key=f"fir:{fir.id}:AT_RISK",
                    complaint_id=cid,
                    breakdown_request_id=br.id,
                    stage="FIR_AND_JOB_CARD",
                    level="AT_RISK",
                    message=f"FIR ({fir.service_mode}) target at risk for {br.request_no}.",
                    preferred_users=preferred + ([fir.technician_id] if fir.technician_id else []),
                )
                if a:
                    created.append(a)

        # 4. Diagnosis SOP SLA (4h)
        diag = (
            db.query(VSDiagnosticSOPRun)
            .filter(VSDiagnosticSOPRun.complaint_id == cid, VSDiagnosticSOPRun.outcome == "PENDING")
            .order_by(VSDiagnosticSOPRun.id.desc())
            .first()
        )
        if diag and now > ensure_aware(diag.target_due_at):
            a = _emit_alert_once(
                db,
                alert_key=f"diag:{diag.id}:BREACHED",
                complaint_id=cid,
                breakdown_request_id=br.id,
                stage="SOP_DIAGNOSIS",
                level="BREACHED",
                message=f"Diagnostic SOP SLA (4h) breached for {br.request_no}.",
                preferred_users=preferred + ([diag.technician_id] if diag.technician_id else []),
            )
            if a:
                created.append(a)

        # 5. OEM Escalation RCA SLA (24h)
        esc = (
            db.query(VSOEMEscalation)
            .filter(VSOEMEscalation.complaint_id == cid, VSOEMEscalation.rca_submitted_at.is_(None))
            .order_by(VSOEMEscalation.id.desc())
            .first()
        )
        if esc and now > ensure_aware(esc.due_at):
            a = _emit_alert_once(
                db,
                alert_key=f"oem:{esc.id}:BREACHED",
                complaint_id=cid,
                breakdown_request_id=br.id,
                stage="OEM_ESCALATION",
                level="BREACHED",
                message=f"OEM Initial RCA (24h) overdue for {esc.escalation_no}.",
                preferred_users=preferred + ([esc.oem_owner_id] if esc.oem_owner_id else []),
            )
            if a:
                created.append(a)

        # 6. Warranty Decision SLA (2h post-RCA)
        wa = (
            db.query(VSWarrantyAssessment)
            .filter(VSWarrantyAssessment.complaint_id == cid, VSWarrantyAssessment.decision == "PENDING")
            .first()
        )
        if wa and wa.target_due_at and now > ensure_aware(wa.target_due_at):
            a = _emit_alert_once(
                db,
                alert_key=f"wa:{wa.id}:BREACHED",
                complaint_id=cid,
                breakdown_request_id=br.id,
                stage="WARRANTY_DECISION",
                level="BREACHED",
                message=f"Warranty decision SLA breached for {br.request_no}.",
                preferred_users=preferred,
            )
            if a:
                created.append(a)

        # 7. HO Technical Approval SLA (24h)
        ho_pending = (
            db.query(VSTechnicalApproval)
            .filter(VSTechnicalApproval.complaint_id == cid, VSTechnicalApproval.decision == "PENDING")
            .all()
        )
        for ho in ho_pending:
            if now > ensure_aware(ho.target_due_at):
                a = _emit_alert_once(
                    db,
                    alert_key=f"ho:{ho.id}:BREACHED",
                    complaint_id=cid,
                    breakdown_request_id=br.id,
                    stage="HO_TECHNICAL_APPROVAL",
                    level="BREACHED",
                    message=f"HO Technical Approval {ho.approval_no} exceeded 24h SLA.",
                    preferred_users=preferred + ([ho.approver_id] if ho.approver_id else []),
                )
                if a:
                    created.append(a)

        # 8. Parts Dispatch SLA (72h max)
        dispatches = (
            db.query(VSPartDispatch)
            .filter(VSPartDispatch.complaint_id == cid, VSPartDispatch.status.in_(["PENDING", "DISPATCHED", "DELAYED"]))
            .all()
        )
        for disp in dispatches:
            if now > ensure_aware(disp.target_max_at):
                a = _emit_alert_once(
                    db,
                    alert_key=f"disp:{disp.id}:BREACHED",
                    complaint_id=cid,
                    breakdown_request_id=br.id,
                    stage="PARTS_DISPATCH_RECEIPT",
                    level="BREACHED",
                    message=f"Parts dispatch {disp.dispatch_no} exceeded 72h target window.",
                    preferred_users=preferred,
                )
                if a:
                    created.append(a)

    # 9. Independent Quality Track (Stage 14 & 15): Failed-part returns, OEM inspections, RCA/8D
    open_returns = (
        db.query(VSFailedPartReturn)
        .filter(VSFailedPartReturn.status.in_(["OPEN", "RMA_ISSUED"]))
        .all()
    )
    for fpr in open_returns:
        if now > ensure_aware(fpr.due_date):
            a = _emit_alert_once(
                db,
                alert_key=f"fpr:{fpr.id}:BREACHED",
                complaint_id=fpr.complaint_id,
                breakdown_request_id=fpr.breakdown_request_id,
                stage="FAILED_PART_RETURN",
                level="BREACHED",
                message=f"Failed-part return {fpr.return_no} is overdue.",
            )
            if a:
                created.append(a)

    open_inspections = (
        db.query(VSOEMInspection)
        .filter(VSOEMInspection.status != "COMPLETED")
        .all()
    )
    for insp in open_inspections:
        if now > ensure_aware(insp.due_date):
            a = _emit_alert_once(
                db,
                alert_key=f"insp:{insp.id}:BREACHED",
                complaint_id=insp.complaint_id,
                breakdown_request_id=None,
                stage="OEM_INSPECTION",
                level="BREACHED",
                message=f"OEM inspection for failed-part return #{insp.failed_part_return_id} exceeded 7 working days.",
                preferred_users=[insp.inspector_id] if insp.inspector_id else None,
            )
            if a:
                created.append(a)

    open_rcas = (
        db.query(VSRCA8DAction)
        .filter(VSRCA8DAction.status != "CLOSED")
        .all()
    )
    for rca in open_rcas:
        if now > ensure_aware(rca.due_date):
            a = _emit_alert_once(
                db,
                alert_key=f"rca:{rca.id}:BREACHED",
                complaint_id=rca.complaint_id,
                breakdown_request_id=None,
                stage="RCA_8D",
                level="BREACHED",
                message=f"RCA/8D action {rca.action_no} ({rca.severity}) is overdue.",
                preferred_users=[rca.owner_id] if rca.owner_id else None,
            )
            if a:
                created.append(a)

    db.flush()
    return created


async def vs_sla_monitor_loop() -> None:
    while True:
        try:
            with SessionLocal() as db:
                evaluate_vs_slas(db)
                db.commit()
        except Exception as exc:
            print(f"Error in VS SLA monitor loop: {exc}")
        await asyncio.sleep(60)
