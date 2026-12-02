"""Business logic, gate checks, stock reservation, and SLA math for the 16-stage Konwert Service Workflow."""

from __future__ import annotations

from datetime import UTC, date, datetime, time, timedelta
import secrets
from typing import Any, Optional
import uuid

from fastapi import HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.branch import Branch
from app.models.enums import ComplaintCategory, ComplaintSeverity, ComplaintStatus, RegisteredVia
from app.models.inventory import (
    InvItem,
    InvPurchaseRequest,
    InvPurchaseRequestLine,
    InvStockBalance,
    InvStore,
    InvSupplier,
)
from app.models.notification import Notification
from app.models.user import User, UserStatus
from app.models.vehicle_service import (
    VSComplaint,
    VSComplaintNote,
    VSComponentHistory,
    VSKit,
    VSVehicle,
    VSVehicleComponent,
)
from app.models.vs_breakdown_workflow import (
    VSBreakdownRequest,
    VSCustomerUpdateLog,
    VSDeliveryHandover,
    VSDiagnosticSOPRun,
    VSDiagnosticSOPTemplate,
    VSDowntimeSupportReview,
    VSFailedPartReturn,
    VSJobCardFIR,
    VSOEMEscalation,
    VSOEMInspection,
    VSPDIRCheck,
    VSPartDispatch,
    VSPartReservation,
    VSPartSourcingRequest,
    VSRCA8DAction,
    VSRepairExecution,
    VSServiceEstimate,
    VSServiceEstimateLine,
    VSSupplierNPDReview,
    VSTechnicalApproval,
    VSWarrantyAssessment,
    VSWorkflowAuditLog,
    VSWorkflowSLAAlert,
    VSWorkflowSettings,
)
from app.services.document_numbering import generate_next_document_number
from app.services.push_notification_service import send_push_to_user


WORKFLOW_STAGES: tuple[str, ...] = (
    "BREAKDOWN_RECEIVED",
    "FIR_AND_JOB_CARD",
    "SOP_DIAGNOSIS",
    "OEM_ESCALATION",
    "WARRANTY_DECISION",
    "WARRANTY_PENDING",
    "CUSTOMER_CONSENT",
    "HO_TECHNICAL_APPROVAL",
    "PARTS_CHECK_RESERVATION",
    "PARTS_DISPATCH_RECEIPT",
    "REPAIR_IN_PROGRESS",
    "PDIR_SAFETY_CHECK",
    "READY_FOR_DELIVERY",
    "JOB_CARD_CLOSED",
)


def now_utc() -> datetime:
    return datetime.now(UTC)


def ensure_aware(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt


def get_or_create_settings(db: Session) -> VSWorkflowSettings:
    rec = db.get(VSWorkflowSettings, 1)
    if rec is None:
        rec = VSWorkflowSettings(id=1)
        db.add(rec)
        db.flush()
    return rec


def add_working_days(start_dt: datetime, days: int, working_days: list[int] | None = None) -> datetime:
    allowed = set(working_days if working_days is not None else [0, 1, 2, 3, 4, 5])
    if not allowed:
        allowed = {0, 1, 2, 3, 4, 5}
    cur = ensure_aware(start_dt) or now_utc()
    remaining = max(0, int(days))
    while remaining > 0:
        cur = cur + timedelta(days=1)
        if cur.weekday() in allowed:
            remaining -= 1
    return cur


def compute_deadline(
    start_dt: datetime,
    *,
    minutes: int = 0,
    hours: int = 0,
    days: int = 0,
    settings: Optional[VSWorkflowSettings] = None,
    force_working_days: bool = False,
) -> datetime:
    base = ensure_aware(start_dt) or now_utc()
    if force_working_days and days > 0:
        return add_working_days(base, days, settings.working_days if settings else None)

    if settings and settings.sla_calendar_mode == "BUSINESS_HOURS" and (minutes > 0 or hours > 0):
        # Advance minute-by-minute across configured working windows
        try:
            sh, sm = (int(x) for x in (settings.working_hours_start or "09:00").split(":"))
            eh, em = (int(x) for x in (settings.working_hours_end or "18:00").split(":"))
        except Exception:
            sh, sm, eh, em = 9, 0, 18, 0
        start_t = time(sh, sm)
        end_t = time(eh, em)
        allowed_days = set(settings.working_days or [0, 1, 2, 3, 4, 5]) or {0, 1, 2, 3, 4, 5}
        remaining_mins = minutes + hours * 60
        cur = base
        safety = 0
        while remaining_mins > 0 and safety < 3650:
            safety += 1
            if cur.weekday() not in allowed_days:
                cur = datetime.combine(cur.date() + timedelta(days=1), start_t, tzinfo=cur.tzinfo)
                continue
            win_start = datetime.combine(cur.date(), start_t, tzinfo=cur.tzinfo)
            win_end = datetime.combine(cur.date(), end_t, tzinfo=cur.tzinfo)
            if cur < win_start:
                cur = win_start
            if cur >= win_end:
                cur = datetime.combine(cur.date() + timedelta(days=1), start_t, tzinfo=cur.tzinfo)
                continue
            avail_mins = int((win_end - cur).total_seconds() // 60)
            if avail_mins <= 0:
                cur = datetime.combine(cur.date() + timedelta(days=1), start_t, tzinfo=cur.tzinfo)
                continue
            step = min(remaining_mins, avail_mins)
            cur = cur + timedelta(minutes=step)
            remaining_mins -= step
        return cur

    return base + timedelta(days=days, hours=hours, minutes=minutes)


def compute_sla_status(
    due_at: Optional[datetime],
    completed_at: Optional[datetime] = None,
    *,
    paused: bool = False,
) -> str:
    if completed_at is not None:
        if due_at is None:
            return "MET"
        return "MET" if ensure_aware(completed_at) <= ensure_aware(due_at) else "BREACHED"
    if paused:
        return "PAUSED"
    if due_at is None:
        return "ON_TRACK"
    now = now_utc()
    due = ensure_aware(due_at)
    assert due is not None
    if now > due:
        return "BREACHED"
    # Within 25% or 30 mins of due time
    remaining_secs = (due - now).total_seconds()
    if remaining_secs <= 1800:
        return "AT_RISK"
    return "ON_TRACK"


def log_audit(
    db: Session,
    *,
    complaint_id: Optional[int],
    breakdown_request_id: Optional[int],
    entity_type: str,
    entity_id: Optional[int],
    action: str,
    actor: User | None,
    from_value: Optional[str] = None,
    to_value: Optional[str] = None,
    notes: Optional[str] = None,
    actor_name_override: Optional[str] = None,
) -> VSWorkflowAuditLog:
    entry = VSWorkflowAuditLog(
        complaint_id=complaint_id,
        breakdown_request_id=breakdown_request_id,
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        from_value=from_value,
        to_value=to_value,
        notes=notes,
        actor_id=actor.id if actor else None,
        actor_name=actor_name_override or (actor.full_name if actor else "System"),
    )
    db.add(entry)
    db.flush()
    return entry


def notify_users(
    db: Session,
    user_ids: list[int],
    message: str,
    *,
    title: str = "Vehicle Service Alert",
    url: str = "/vehicle-service/control-tower",
) -> None:
    seen: set[int] = set()
    for uid in user_ids:
        if not uid or uid in seen:
            continue
        seen.add(uid)
        db.add(Notification(user_id=uid, message=message))
        try:
            send_push_to_user(db=db, user_id=uid, title=title, body=message, url=url)
        except Exception:
            pass
    db.flush()


def notify_active_service_team(
    db: Session,
    message: str,
    *,
    preferred_user_ids: Optional[list[int]] = None,
    title: str = "Vehicle Service SLA Alert",
    url: str = "/vehicle-service/control-tower",
) -> None:
    targets = [u for u in (preferred_user_ids or []) if u]
    if not targets:
        active_users = db.query(User.id).filter(User.status == UserStatus.ACTIVE).all()
        targets = [r[0] for r in active_users]
    notify_users(db, targets, message, title=title, url=url)


def _generate_doc_no(db: Session, doc_type: str, prefix: str, name: str, desc: str) -> str:
    return generate_next_document_number(
        db,
        document_type=doc_type,
        default_prefix=prefix,
        default_padding=4,
        default_name=name,
        default_description=desc,
    )


def _sync_pause_state(br: VSBreakdownRequest, should_pause: bool) -> None:
    now = now_utc()
    if should_pause and not br.sla_paused:
        br.sla_paused = True
        br.sla_paused_at = now
    elif not should_pause and br.sla_paused:
        if br.sla_paused_at:
            paused_secs = max(0, int((now - ensure_aware(br.sla_paused_at)).total_seconds()))
            br.sla_paused_total_seconds = int(br.sla_paused_total_seconds or 0) + paused_secs
        br.sla_paused = False
        br.sla_paused_at = None


def _require_fk(db: Session, model: type[Any], record_id: Any, label: str) -> Any:
    if record_id is None:
        return None
    obj = db.get(model, int(record_id))
    if obj is None:
        raise HTTPException(status_code=422, detail=f"Selected {label} (id={record_id}) does not exist")
    return obj


def _resolve_vehicle_and_kit(
    db: Session,
    *,
    vehicle_id: Optional[int],
    kit_id: Optional[int],
    vehicle_reg_no: Optional[str],
    vin_chassis_no: Optional[str],
    retrofit_kit_no: Optional[str],
    customer_name: str,
    customer_phone: str,
) -> tuple[Optional[VSVehicle], Optional[VSKit]]:
    vehicle = _require_fk(db, VSVehicle, vehicle_id, "vehicle") if vehicle_id is not None else None
    kit = _require_fk(db, VSKit, kit_id, "retrofit kit") if kit_id is not None else None

    if not kit and retrofit_kit_no:
        kit = db.query(VSKit).filter(VSKit.kit_number == retrofit_kit_no.strip()).first()

    if not vehicle and vehicle_reg_no:
        clean_reg = vehicle_reg_no.strip().upper()
        vehicle = db.query(VSVehicle).filter(VSVehicle.vehicle_number == clean_reg).first()

    if not vehicle and vin_chassis_no:
        clean_vin = vin_chassis_no.strip().upper()
        vehicle = db.query(VSVehicle).filter(func.upper(VSVehicle.chassis_number) == clean_vin).first()

    if not vehicle and kit:
        vehicle = db.query(VSVehicle).filter(VSVehicle.kit_id == kit.id).first()

    if not vehicle and (vehicle_reg_no or vin_chassis_no):
        reg = (vehicle_reg_no or vin_chassis_no or "").strip().upper()
        vehicle = VSVehicle(
            vehicle_number=reg,
            chassis_number=(vin_chassis_no or "").strip().upper() or None,
            kit_id=kit.id if kit else None,
            owner_name=customer_name,
            owner_phone=customer_phone,
            qr_token=uuid.uuid4().hex,
            is_active=True,
        )
        db.add(vehicle)
        db.flush()

    if vehicle and not kit and vehicle.kit_id:
        kit = db.get(VSKit, vehicle.kit_id)
    if vehicle and vin_chassis_no and not vehicle.chassis_number:
        vehicle.chassis_number = vin_chassis_no.strip().upper()

    return vehicle, kit


def get_breakdown_by_complaint(db: Session, complaint_id: int) -> Optional[VSBreakdownRequest]:
    return (
        db.query(VSBreakdownRequest)
        .filter(VSBreakdownRequest.complaint_id == complaint_id)
        .first()
    )


def ensure_workflow_for_complaint(
    db: Session,
    complaint: VSComplaint,
    actor: Optional[User] = None,
) -> VSBreakdownRequest:
    """Attach a workflow record to a pre-existing VSComplaint when needed without altering VSComplaint.status."""
    existing = get_breakdown_by_complaint(db, complaint.id)
    if existing:
        return existing

    veh = complaint.vehicle
    kit = veh.kit if veh else None
    bat_sn = None
    mot_sn = None
    if veh and veh.components:
        for comp in veh.components:
            ctype = (comp.component_type or "").upper()
            if "BATTERY" in ctype and not bat_sn:
                bat_sn = comp.serial_number
            elif "MOTOR" in ctype and not mot_sn:
                mot_sn = comp.serial_number

    created_at = ensure_aware(complaint.created_at) or now_utc()
    req_no = _generate_doc_no(
        db,
        "vs_breakdown_request",
        "BR-",
        "Vehicle Breakdown Request",
        "Sequence for Vehicle Service Breakdown Requests",
    )
    br = VSBreakdownRequest(
        request_no=req_no,
        report_channel="QR" if complaint.registered_via == RegisteredVia.QR else "CALL_CENTER",
        priority="P1" if complaint.severity in (ComplaintSeverity.CRITICAL, ComplaintSeverity.HIGH) else "P2",
        vehicle_id=complaint.vehicle_id,
        kit_id=kit.id if kit else None,
        complaint_id=complaint.id,
        assigned_advisor_id=complaint.assigned_to_id,
        current_owner_id=complaint.assigned_to_id or (actor.id if actor else None),
        created_by_id=actor.id if actor else None,
        customer_name=(veh.owner_name if veh else complaint.reported_by),
        customer_phone=(veh.owner_phone if veh else complaint.reported_phone),
        reported_by_name=complaint.reported_by,
        reported_by_phone=complaint.reported_phone,
        vin_chassis_no=veh.chassis_number if veh else None,
        vehicle_reg_no=veh.vehicle_number if veh else None,
        retrofit_kit_no=kit.kit_number if kit else None,
        battery_serial_no=bat_sn,
        motor_serial_no=mot_sn,
        breakdown_at=created_at,
        breakdown_location=complaint.gps_address or complaint.reporter_address or "Reported Location",
        gps_latitude=complaint.gps_latitude,
        gps_longitude=complaint.gps_longitude,
        odometer_km=complaint.odometer_reading,
        voc_description=complaint.description,
        evidence_urls=[],
        response_timer_started_at=created_at,
        downtime_started_at=created_at,
        workflow_stage="BREAKDOWN_RECEIVED",
        next_action="Create FIR & assign technician",
    )
    db.add(br)
    db.flush()
    log_audit(
        db,
        complaint_id=complaint.id,
        breakdown_request_id=br.id,
        entity_type="VSBreakdownRequest",
        entity_id=br.id,
        action="LINKED_TO_JOB_CARD",
        actor=actor,
        to_value=br.workflow_stage,
        notes=f"Workflow linked to Job Card {complaint.complaint_no}",
    )
    return br


# ---------------------------------------------------------------------------
# Stage 1: Breakdown Intake
# ---------------------------------------------------------------------------
def create_breakdown_request(db: Session, payload: dict[str, Any], current_user: User) -> VSBreakdownRequest:
    now = now_utc()
    _require_fk(db, Application, payload.get("customer_application_id"), "customer application")
    _require_fk(db, Branch, payload.get("service_center_id"), "service center / branch")
    advisor_id = payload.get("assigned_advisor_id")
    _require_fk(db, User, advisor_id, "assigned service advisor")

    vehicle, kit = _resolve_vehicle_and_kit(
        db,
        vehicle_id=payload.get("vehicle_id"),
        kit_id=payload.get("kit_id"),
        vehicle_reg_no=payload.get("vehicle_reg_no"),
        vin_chassis_no=payload.get("vin_chassis_no"),
        retrofit_kit_no=payload.get("retrofit_kit_no"),
        customer_name=payload["customer_name"],
        customer_phone=payload["customer_phone"],
    )

    req_no = _generate_doc_no(
        db,
        "vs_breakdown_request",
        "BR-",
        "Vehicle Breakdown Request",
        "Sequence for Vehicle Service Breakdown Requests",
    )
    breakdown_at = ensure_aware(payload.get("breakdown_at")) or now
    br = VSBreakdownRequest(
        request_no=req_no,
        report_channel=payload.get("report_channel", "CALL_CENTER"),
        priority=payload.get("priority", "P1"),
        customer_application_id=payload.get("customer_application_id"),
        service_center_id=payload.get("service_center_id"),
        vehicle_id=vehicle.id if vehicle else None,
        kit_id=kit.id if kit else None,
        assigned_advisor_id=advisor_id,
        current_owner_id=advisor_id or current_user.id,
        created_by_id=current_user.id,
        customer_name=payload["customer_name"].strip(),
        customer_phone=payload["customer_phone"].strip(),
        reported_by_name=payload["reported_by_name"].strip(),
        reported_by_phone=payload["reported_by_phone"].strip(),
        vin_chassis_no=(payload.get("vin_chassis_no") or (vehicle.chassis_number if vehicle else None)),
        vehicle_reg_no=(payload.get("vehicle_reg_no") or (vehicle.vehicle_number if vehicle else None)),
        retrofit_kit_no=(payload.get("retrofit_kit_no") or (kit.kit_number if kit else None)),
        battery_serial_no=payload.get("battery_serial_no"),
        motor_serial_no=payload.get("motor_serial_no"),
        breakdown_at=breakdown_at,
        breakdown_location=payload["breakdown_location"].strip(),
        gps_latitude=payload.get("gps_latitude"),
        gps_longitude=payload.get("gps_longitude"),
        odometer_km=payload.get("odometer_km"),
        battery_soc_pct=payload.get("battery_soc_pct"),
        voc_description=payload["voc_description"].strip(),
        evidence_urls=list(payload.get("evidence_urls") or []),
        response_timer_started_at=now,
        downtime_started_at=breakdown_at,
        workflow_stage="BREAKDOWN_RECEIVED",
        next_action="Create FIR and ERP Job Card",
    )
    db.add(br)
    db.flush()

    log_audit(
        db,
        complaint_id=None,
        breakdown_request_id=br.id,
        entity_type="VSBreakdownRequest",
        entity_id=br.id,
        action="BREAKDOWN_CREATED",
        actor=current_user,
        to_value="BREAKDOWN_RECEIVED",
        notes=f"Channel: {br.report_channel}, Priority: {br.priority}",
    )
    if advisor_id:
        notify_users(
            db,
            [advisor_id],
            f"New {br.priority} Breakdown Request {br.request_no} assigned for {br.vehicle_reg_no or br.vin_chassis_no or br.customer_name}",
            title="Breakdown Assigned",
        )
    return br


def update_breakdown_request(
    db: Session, request_id: int, payload: dict[str, Any], current_user: User
) -> VSBreakdownRequest:
    br = db.get(VSBreakdownRequest, request_id)
    if not br:
        raise HTTPException(status_code=404, detail="Breakdown request not found")
    if br.is_closed:
        raise HTTPException(status_code=409, detail="Cannot update a closed breakdown request")

    _require_fk(db, Application, payload.get("customer_application_id"), "customer application")
    _require_fk(db, Branch, payload.get("service_center_id"), "service center / branch")
    _require_fk(db, VSVehicle, payload.get("vehicle_id"), "vehicle")
    _require_fk(db, VSKit, payload.get("kit_id"), "retrofit kit")
    _require_fk(db, User, payload.get("assigned_advisor_id"), "assigned service advisor")

    for field in (
        "report_channel",
        "priority",
        "customer_application_id",
        "service_center_id",
        "vehicle_id",
        "kit_id",
        "assigned_advisor_id",
        "customer_name",
        "customer_phone",
        "reported_by_name",
        "reported_by_phone",
        "vin_chassis_no",
        "vehicle_reg_no",
        "retrofit_kit_no",
        "battery_serial_no",
        "motor_serial_no",
        "breakdown_at",
        "breakdown_location",
        "gps_latitude",
        "gps_longitude",
        "odometer_km",
        "battery_soc_pct",
        "voc_description",
        "evidence_urls",
    ):
        if field in payload and payload[field] is not None:
            val = ensure_aware(payload[field]) if field == "breakdown_at" else payload[field]
            setattr(br, field, val)

    if payload.get("assigned_advisor_id") is not None:
        br.current_owner_id = payload["assigned_advisor_id"]

    db.flush()
    log_audit(
        db,
        complaint_id=br.complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSBreakdownRequest",
        entity_id=br.id,
        action="BREAKDOWN_UPDATED",
        actor=current_user,
    )
    return br


def delete_breakdown_request(db: Session, request_id: int) -> None:
    br = db.get(VSBreakdownRequest, request_id)
    if not br:
        raise HTTPException(status_code=404, detail="Breakdown request not found")
    if br.complaint_id is not None or br.is_closed:
        raise HTTPException(
            status_code=409,
            detail="Cannot delete a breakdown request linked to an ERP Job Card or already closed",
        )
    db.delete(br)
    db.flush()


# ---------------------------------------------------------------------------
# Stage 2: Create FIR & Job Card
# ---------------------------------------------------------------------------
def create_fir_and_job_card(
    db: Session,
    breakdown_request_id: int,
    payload: dict[str, Any],
    current_user: User,
    *,
    reject_if_linked: bool = False,
) -> tuple[VSBreakdownRequest, VSComplaint, VSJobCardFIR]:
    br = db.get(VSBreakdownRequest, breakdown_request_id)
    if not br:
        raise HTTPException(status_code=404, detail="Breakdown request not found")
    if reject_if_linked and br.complaint_id is not None:
        raise HTTPException(
            status_code=409,
            detail="Job Card already created for this breakdown request",
        )

    settings = get_or_create_settings(db)
    now = now_utc()
    service_mode = payload.get("service_mode", "CENTER")
    if service_mode not in ("CENTER", "OFFSITE"):
        raise HTTPException(status_code=422, detail="service_mode must be CENTER or OFFSITE")

    tech_id = payload.get("technician_id")
    if tech_id is not None and db.get(User, tech_id) is None:
        raise HTTPException(status_code=422, detail="Selected technician does not exist")

    # Ensure a VSVehicle exists for VSComplaint FK
    vehicle = db.get(VSVehicle, br.vehicle_id) if br.vehicle_id else None
    if not vehicle:
        vehicle, kit = _resolve_vehicle_and_kit(
            db,
            vehicle_id=br.vehicle_id,
            kit_id=br.kit_id,
            vehicle_reg_no=br.vehicle_reg_no or br.request_no,
            vin_chassis_no=br.vin_chassis_no,
            retrofit_kit_no=br.retrofit_kit_no,
            customer_name=br.customer_name,
            customer_phone=br.customer_phone,
        )
        assert vehicle is not None
        br.vehicle_id = vehicle.id
        if kit and not br.kit_id:
            br.kit_id = kit.id

    # Create or link VSComplaint (ERP Job Card) without modifying existing Status Changing Flow or SMS
    if br.complaint_id:
        complaint = db.get(VSComplaint, br.complaint_id)
        if not complaint:
            raise HTTPException(status_code=404, detail="Linked Job Card not found")
    else:
        complaint_no = _generate_doc_no(
            db,
            "complaint",
            "VC-",
            "Vehicle Service Complaint",
            "Unique sequence identifier for customer and staff vehicle service complaints",
        )
        sev = ComplaintSeverity.CRITICAL if br.priority == "P1" else (
            ComplaintSeverity.HIGH if br.priority == "P2" else ComplaintSeverity.MEDIUM
        )
        complaint = VSComplaint(
            complaint_no=complaint_no,
            vehicle_id=vehicle.id,
            reported_by=br.reported_by_name,
            reported_phone=br.reported_by_phone,
            reporter_address=br.breakdown_location,
            source=payload.get("source") or br.report_channel.lower(),
            category=payload.get("category") or ComplaintCategory.BREAKDOWN,
            severity=sev,
            description=br.voc_description,
            gps_latitude=br.gps_latitude,
            gps_longitude=br.gps_longitude,
            gps_address=br.breakdown_location,
            registered_via=RegisteredVia.STAFF,
            status=ComplaintStatus.ASSIGNED if tech_id else ComplaintStatus.OPEN,
            assigned_to_id=tech_id,
            odometer_reading=payload.get("odometer_km") if payload.get("odometer_km") is not None else br.odometer_km,
        )
        db.add(complaint)
        db.flush()
        db.add(
            VSComplaintNote(
                complaint_id=complaint.id,
                author_id=current_user.id,
                author_name=current_user.full_name,
                note=f"ERP Job Card created from Breakdown Request {br.request_no} ({service_mode}).",
                is_status_change=False,
            )
        )
        br.complaint_id = complaint.id

    target_mins = (
        settings.center_fir_target_minutes
        if service_mode == "CENTER"
        else settings.offsite_fir_target_minutes
    )
    target_due = compute_deadline(br.response_timer_started_at, minutes=target_mins, settings=settings)

    fir = db.query(VSJobCardFIR).filter(VSJobCardFIR.complaint_id == complaint.id).first()
    completed_at = ensure_aware(payload.get("completed_at")) or (
        now if payload.get("mark_completed", True) else None
    )
    sla_status = compute_sla_status(target_due, completed_at)

    if fir is None:
        fir = VSJobCardFIR(
            complaint_id=complaint.id,
            breakdown_request_id=br.id,
            technician_id=tech_id or complaint.assigned_to_id,
            service_mode=service_mode,
            initial_observations=payload["initial_observations"].strip(),
            odometer_km=payload.get("odometer_km"),
            battery_soc_pct=payload.get("battery_soc_pct"),
            fault_codes=list(payload.get("fault_codes") or []),
            evidence_urls=list(payload.get("evidence_urls") or []),
            target_due_at=target_due,
            completed_at=completed_at,
            sla_status=sla_status,
        )
        db.add(fir)
    else:
        fir.technician_id = tech_id or fir.technician_id
        fir.service_mode = service_mode
        fir.initial_observations = payload["initial_observations"].strip()
        fir.odometer_km = payload.get("odometer_km")
        fir.battery_soc_pct = payload.get("battery_soc_pct")
        fir.fault_codes = list(payload.get("fault_codes") or [])
        fir.evidence_urls = list(payload.get("evidence_urls") or [])
        fir.target_due_at = target_due
        if completed_at:
            fir.completed_at = completed_at
        fir.sla_status = compute_sla_status(fir.target_due_at, fir.completed_at)

    db.flush()

    diag_due = compute_deadline(now, hours=settings.diagnosis_target_hours, settings=settings)
    old_stage = br.workflow_stage
    br.workflow_stage = "SOP_DIAGNOSIS" if fir.completed_at else "FIR_AND_JOB_CARD"
    br.current_owner_id = fir.technician_id or br.assigned_advisor_id or current_user.id
    br.next_action = "Complete P1/P2 Diagnostic SOP" if fir.completed_at else "Complete FIR"
    br.next_action_due_at = diag_due if fir.completed_at else target_due

    log_audit(
        db,
        complaint_id=complaint.id,
        breakdown_request_id=br.id,
        entity_type="VSJobCardFIR",
        entity_id=fir.id,
        action="FIR_RECORDED",
        actor=current_user,
        from_value=old_stage,
        to_value=br.workflow_stage,
        notes=f"Mode: {service_mode}, SLA: {fir.sla_status}",
    )
    if fir.sla_status == "BREACHED":
        notify_active_service_team(
            db,
            f"FIR target missed ({service_mode}) for {br.request_no} / {complaint.complaint_no}.",
            preferred_user_ids=[br.assigned_advisor_id, fir.technician_id],
            title="FIR SLA Missed",
        )
    return br, complaint, fir


# ---------------------------------------------------------------------------
# Stage 3: Diagnostic SOP & Resolution Decision
# ---------------------------------------------------------------------------
def save_diagnostic_sop_run(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSDiagnosticSOPRun:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    settings = get_or_create_settings(db)

    tpl = _require_fk(db, VSDiagnosticSOPTemplate, payload.get("template_id"), "diagnostic SOP template")
    _require_fk(db, User, payload.get("technician_id"), "technician")
    sop_code = payload.get("sop_code") or (tpl.code if tpl else "")
    sop_version = payload.get("sop_version") or (tpl.version if tpl else "1.0")
    if not sop_code:
        raise HTTPException(status_code=422, detail="SOP code or template is required")

    run = (
        db.query(VSDiagnosticSOPRun)
        .filter(VSDiagnosticSOPRun.complaint_id == complaint_id)
        .order_by(VSDiagnosticSOPRun.id.desc())
        .first()
    )
    now = now_utc()
    target_due = compute_deadline(now, hours=settings.diagnosis_target_hours, settings=settings)

    answers = dict(payload.get("checklist_answers") or {})
    evidence = list(payload.get("evidence_urls") or [])
    test_results = payload.get("test_results")
    observations = payload.get("observations")

    # Evaluate completeness against template schema (if template supplied)
    is_complete = bool((test_results or "").strip()) and bool((observations or "").strip())
    if tpl and tpl.checklist_schema:
        for item in tpl.checklist_schema:
            key = str(item.get("key") or "")
            if item.get("required") and (key not in answers or answers.get(key) in (None, "", [])):
                is_complete = False
                break
            if item.get("evidence_required") and len(evidence) == 0:
                is_complete = False
                break

    if run is None or payload.get("create_new"):
        run = VSDiagnosticSOPRun(
            complaint_id=complaint_id,
            template_id=tpl.id if tpl else None,
            sop_code=sop_code,
            sop_version=sop_version,
            technician_id=payload.get("technician_id") or complaint.assigned_to_id or current_user.id,
            checklist_answers=answers,
            test_results=test_results,
            observations=observations,
            evidence_urls=evidence,
            target_due_at=target_due,
            outcome="PENDING",
            is_complete=is_complete,
        )
        db.add(run)
    else:
        if tpl:
            run.template_id = tpl.id
        run.sop_code = sop_code
        run.sop_version = sop_version
        if payload.get("technician_id"):
            run.technician_id = payload["technician_id"]
        run.checklist_answers = answers
        run.test_results = test_results
        run.observations = observations
        run.evidence_urls = evidence
        run.is_complete = is_complete

    db.flush()
    br.workflow_stage = "SOP_DIAGNOSIS"
    br.current_owner_id = run.technician_id
    br.next_action = "Complete SOP diagnosis and decide outcome"
    br.next_action_due_at = run.target_due_at

    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSDiagnosticSOPRun",
        entity_id=run.id,
        action="SOP_DIAGNOSIS_SAVED",
        actor=current_user,
        to_value=f"complete={is_complete}",
        notes=f"SOP {sop_code} v{sop_version}",
    )
    return run


def decide_diagnostic_sop(
    db: Session,
    complaint_id: int,
    outcome: str,
    payload: dict[str, Any],
    current_user: User,
) -> tuple[VSDiagnosticSOPRun, Optional[VSOEMEscalation]]:
    if outcome not in ("RESOLVED", "UNRESOLVED"):
        raise HTTPException(status_code=422, detail="Outcome must be RESOLVED or UNRESOLVED")

    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    settings = get_or_create_settings(db)

    run = (
        db.query(VSDiagnosticSOPRun)
        .filter(VSDiagnosticSOPRun.complaint_id == complaint_id)
        .order_by(VSDiagnosticSOPRun.id.desc())
        .first()
    )
    if not run:
        raise HTTPException(status_code=409, detail="Record a diagnostic SOP run before selecting an outcome")

    if outcome == "RESOLVED":
        if not run.is_complete or not (run.test_results and run.observations) or len(run.evidence_urls or []) == 0:
            raise HTTPException(
                status_code=409,
                detail="Cannot mark diagnosis resolved until required SOP checks, observations, test results, and evidence are complete",
            )
        run.outcome = "RESOLVED"
        run.completed_at = now_utc()
        old_stage = br.workflow_stage
        br.workflow_stage = "PDIR_SAFETY_CHECK"
        br.next_action = "Complete PDIR, safety checks, and Work Manager release sign-off"
        br.next_action_due_at = None
        log_audit(
            db,
            complaint_id=complaint_id,
            breakdown_request_id=br.id,
            entity_type="VSDiagnosticSOPRun",
            entity_id=run.id,
            action="DIAGNOSIS_RESOLVED",
            actor=current_user,
            from_value=old_stage,
            to_value=br.workflow_stage,
        )
        return run, None

    # UNRESOLVED -> Same-day OEM Engineering escalation (24h RCA)
    run.outcome = "UNRESOLVED"
    run.completed_at = now_utc()
    now = now_utc()
    rca_due = compute_deadline(now, hours=settings.oem_rca_target_hours, settings=settings)

    oem_owner_id = payload.get("oem_owner_id")
    if oem_owner_id is not None and db.get(User, oem_owner_id) is None:
        raise HTTPException(status_code=422, detail="Selected OEM owner does not exist")

    esc_no = _generate_doc_no(
        db,
        "vs_oem_escalation",
        "OEM-",
        "OEM Engineering Escalation",
        "Sequence for Vehicle Service OEM Escalations",
    )
    esc = VSOEMEscalation(
        escalation_no=esc_no,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        vehicle_id=br.vehicle_id,
        diagnosis_run_id=run.id,
        oem_owner_id=oem_owner_id,
        oem_contact_name=payload.get("oem_contact_name"),
        oem_contact_email=payload.get("oem_contact_email"),
        investigation_evidence=list(payload.get("investigation_evidence") or run.evidence_urls or []),
        preliminary_cause=payload.get("preliminary_cause"),
        escalated_at=now,
        due_at=rca_due,
        same_day_due_date=now.date(),
        next_decision_note="Provide initial RCA within 24 hours",
        status="OPEN",
    )
    db.add(esc)
    db.flush()

    old_stage = br.workflow_stage
    br.workflow_stage = "OEM_ESCALATION"
    br.current_owner_id = oem_owner_id or br.current_owner_id
    br.next_action = f"OEM initial RCA ({esc.escalation_no})"
    br.next_action_due_at = rca_due

    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSOEMEscalation",
        entity_id=esc.id,
        action="DIAGNOSIS_UNRESOLVED_ESCALATED",
        actor=current_user,
        from_value=old_stage,
        to_value=br.workflow_stage,
        notes=f"Escalation {esc.escalation_no} created (same-day due)",
    )
    if oem_owner_id:
        notify_users(
            db,
            [oem_owner_id],
            f"OEM Escalation {esc.escalation_no} raised for Job Card {complaint.complaint_no}. Initial RCA due within 24h.",
            title="OEM Escalation Assigned",
        )
    return run, esc


# ---------------------------------------------------------------------------
# Stage 4: OEM Escalation Update / RCA Submission
# ---------------------------------------------------------------------------
def update_oem_escalation(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSOEMEscalation:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    _require_fk(db, User, payload.get("oem_owner_id"), "OEM owner")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    settings = get_or_create_settings(db)

    esc = (
        db.query(VSOEMEscalation)
        .filter(VSOEMEscalation.complaint_id == complaint_id)
        .order_by(VSOEMEscalation.id.desc())
        .first()
    )
    now = now_utc()
    if esc is None:
        esc_no = _generate_doc_no(
            db, "vs_oem_escalation", "OEM-", "OEM Engineering Escalation", "Sequence for OEM Escalations"
        )
        esc = VSOEMEscalation(
            escalation_no=esc_no,
            complaint_id=complaint_id,
            breakdown_request_id=br.id,
            vehicle_id=br.vehicle_id,
            escalated_at=now,
            due_at=compute_deadline(now, hours=settings.oem_rca_target_hours, settings=settings),
            same_day_due_date=now.date(),
            status="OPEN",
        )
        db.add(esc)

    for field in (
        "oem_owner_id",
        "oem_contact_name",
        "oem_contact_email",
        "investigation_evidence",
        "preliminary_cause",
        "initial_rca_summary",
        "next_decision_note",
        "status",
    ):
        if field in payload and payload[field] is not None:
            setattr(esc, field, payload[field])

    if payload.get("initial_rca_summary") and not esc.rca_submitted_at:
        esc.rca_submitted_at = now
        if esc.status == "OPEN":
            esc.status = "RCA_RECEIVED"
        warranty_due = compute_deadline(now, hours=settings.warranty_target_hours, settings=settings)
        br.workflow_stage = "WARRANTY_DECISION"
        br.next_action = "Decide warranty eligibility (2h SLA)"
        br.next_action_due_at = warranty_due

    db.flush()
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSOEMEscalation",
        entity_id=esc.id,
        action="OEM_ESCALATION_UPDATED",
        actor=current_user,
        to_value=esc.status,
        notes=esc.preliminary_cause or esc.initial_rca_summary,
    )
    return esc


# ---------------------------------------------------------------------------
# Stage 5: Warranty Decision
# ---------------------------------------------------------------------------
def save_warranty_decision(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSWarrantyAssessment:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    settings = get_or_create_settings(db)
    decision = payload["decision"]
    if decision not in ("ELIGIBLE", "NOT_ELIGIBLE", "PENDING"):
        raise HTTPException(status_code=422, detail="Decision must be ELIGIBLE, NOT_ELIGIBLE, or PENDING")

    if decision == "PENDING" and (not payload.get("pending_owner_id") or not payload.get("pending_due_at")):
        raise HTTPException(status_code=422, detail="Pending warranty decision requires pending_owner_id and pending_due_at")

    _require_fk(db, VSVehicleComponent, payload.get("affected_component_id"), "affected component")
    _require_fk(db, User, payload.get("approver_id"), "warranty approver")
    _require_fk(db, User, payload.get("pending_owner_id"), "pending warranty owner")

    now = now_utc()
    latest_esc = (
        db.query(VSOEMEscalation)
        .filter(VSOEMEscalation.complaint_id == complaint_id)
        .order_by(VSOEMEscalation.id.desc())
        .first()
    )
    rca_base = (latest_esc.rca_submitted_at if latest_esc and latest_esc.rca_submitted_at else now)
    target_due = compute_deadline(rca_base, hours=settings.warranty_target_hours, settings=settings)

    wa = db.query(VSWarrantyAssessment).filter(VSWarrantyAssessment.complaint_id == complaint_id).first()
    if wa is None:
        wa = VSWarrantyAssessment(
            complaint_id=complaint_id,
            vehicle_id=br.vehicle_id,
            kit_id=br.kit_id,
            target_due_at=target_due,
        )
        db.add(wa)

    old_decision = wa.decision
    wa.affected_component_id = payload.get("affected_component_id", wa.affected_component_id)
    wa.bom_reference = payload.get("bom_reference", wa.bom_reference)
    if "checklist_answers" in payload and payload["checklist_answers"] is not None:
        wa.checklist_answers = dict(payload["checklist_answers"])
    if "supporting_docs" in payload and payload["supporting_docs"] is not None:
        wa.supporting_docs = list(payload["supporting_docs"])
    wa.decision = decision
    wa.decision_reason = payload.get("decision_reason")
    wa.approver_id = payload.get("approver_id") or current_user.id
    if "oem_warranty_auth_ref" in payload and payload["oem_warranty_auth_ref"] is not None:
        wa.oem_warranty_auth_ref = payload["oem_warranty_auth_ref"]

    if decision == "ELIGIBLE":
        wa.decided_at = now
        wa.pending_owner_id = None
        wa.pending_due_at = None
        wa.oem_warranty_auth_status = payload.get("oem_warranty_auth_status") or "REQUESTED"
        if wa.oem_warranty_auth_status == "REQUESTED" and not wa.oem_warranty_auth_requested_at:
            wa.oem_warranty_auth_requested_at = now
        _sync_pause_state(br, False)
        br.workflow_stage = "HO_TECHNICAL_APPROVAL"
        br.next_action = "Obtain HO Technical Approval or check spare parts"
        br.next_action_due_at = compute_deadline(now, hours=settings.ho_approval_target_hours, settings=settings)
    elif decision == "NOT_ELIGIBLE":
        wa.decided_at = now
        wa.pending_owner_id = None
        wa.pending_due_at = None
        wa.oem_warranty_auth_status = payload.get("oem_warranty_auth_status") or "NOT_REQUIRED"
        _sync_pause_state(br, False)
        br.workflow_stage = "CUSTOMER_CONSENT"
        br.next_action = "Prepare estimate and obtain customer consent"
        br.next_action_due_at = None
    else:  # PENDING
        wa.pending_owner_id = payload["pending_owner_id"]
        wa.pending_due_at = ensure_aware(payload["pending_due_at"])
        if payload.get("oem_warranty_auth_status"):
            wa.oem_warranty_auth_status = payload["oem_warranty_auth_status"]
        _sync_pause_state(br, bool(settings.sla_pause_on_warranty_pending))
        br.workflow_stage = "WARRANTY_PENDING"
        br.current_owner_id = wa.pending_owner_id
        br.next_action = "Resolve pending warranty decision"
        br.next_action_due_at = wa.pending_due_at

    db.flush()
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSWarrantyAssessment",
        entity_id=wa.id,
        action="WARRANTY_DECISION_RECORDED",
        actor=current_user,
        from_value=old_decision,
        to_value=decision,
        notes=wa.decision_reason,
    )
    return wa


# ---------------------------------------------------------------------------
# Stage 6: Customer Estimate & Consent
# ---------------------------------------------------------------------------
def upsert_service_estimate(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSServiceEstimate:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    settings = get_or_create_settings(db)

    est = (
        db.query(VSServiceEstimate)
        .filter(VSServiceEstimate.complaint_id == complaint_id)
        .order_by(VSServiceEstimate.id.desc())
        .first()
    )
    if est is None or payload.get("create_new"):
        est_no = _generate_doc_no(
            db, "vs_service_estimate", "EST-", "Service Estimate", "Sequence for Vehicle Service Estimates"
        )
        est = VSServiceEstimate(
            estimate_no=est_no,
            complaint_id=complaint_id,
            consent_token=secrets.token_urlsafe(24),
            recorded_by_id=current_user.id,
        )
        db.add(est)
        db.flush()

    est.lines.clear()
    db.flush()

    sub_parts = 0.0
    sub_labor = 0.0
    tax_total = 0.0
    for ln in payload.get("lines", []):
        _require_fk(db, InvItem, ln.get("inv_item_id"), "inventory item")
        qty = float(ln.get("qty") or 1)
        unit_price = float(ln.get("unit_price") or 0)
        tax_pct = float(ln.get("tax_pct") or 0)
        base_amt = round(qty * unit_price, 2)
        tax_amt = round(base_amt * (tax_pct / 100.0), 2)
        line_total = round(base_amt + tax_amt, 2)
        ltype = ln.get("line_type", "PART")
        if ltype == "LABOR":
            sub_labor += base_amt
        else:
            sub_parts += base_amt
        tax_total += tax_amt
        est.lines.append(
            VSServiceEstimateLine(
                line_type=ltype,
                inv_item_id=ln.get("inv_item_id"),
                description=ln["description"],
                qty=qty,
                unit_price=unit_price,
                tax_pct=tax_pct,
                line_total=line_total,
            )
        )

    est.subtotal_parts = round(sub_parts, 2)
    est.subtotal_labor = round(sub_labor, 2)
    est.tax_amount = round(tax_total, 2)
    est.total_amount = round(sub_parts + sub_labor + tax_total, 2)
    if payload.get("send_to_customer"):
        est.consent_status = "SENT"
        est.sent_at = now_utc()
        _sync_pause_state(br, bool(settings.sla_pause_on_customer_consent))
    db.flush()

    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSServiceEstimate",
        entity_id=est.id,
        action="ESTIMATE_SAVED",
        actor=current_user,
        to_value=f"{est.estimate_no} total={est.total_amount}",
    )
    return est


def record_estimate_consent(
    db: Session,
    estimate_id: int,
    payload: dict[str, Any],
    actor: Optional[User],
    *,
    actor_name_override: Optional[str] = None,
) -> VSServiceEstimate:
    est = db.get(VSServiceEstimate, estimate_id)
    if not est:
        raise HTTPException(status_code=404, detail="Estimate not found")
    decision = payload["consent_status"]
    if decision not in ("APPROVED", "REJECTED"):
        raise HTTPException(status_code=422, detail="Consent decision must be APPROVED or REJECTED")

    br = get_breakdown_by_complaint(db, est.complaint_id)
    settings = get_or_create_settings(db)
    now = now_utc()
    old_status = est.consent_status
    est.consent_status = decision
    est.customer_decision_at = ensure_aware(payload.get("customer_decision_at")) or now
    est.consent_evidence_url = payload.get("consent_evidence_url", est.consent_evidence_url)
    est.consent_remarks = payload.get("consent_remarks", est.consent_remarks)
    if actor:
        est.recorded_by_id = actor.id

    if br:
        _sync_pause_state(br, False)
        if decision == "APPROVED":
            br.workflow_stage = "HO_TECHNICAL_APPROVAL"
            br.next_action = "Request/verify HO Technical Approval & check parts"
            br.next_action_due_at = compute_deadline(now, hours=settings.ho_approval_target_hours, settings=settings)

    db.flush()
    log_audit(
        db,
        complaint_id=est.complaint_id,
        breakdown_request_id=br.id if br else None,
        entity_type="VSServiceEstimate",
        entity_id=est.id,
        action="CUSTOMER_CONSENT_RECORDED",
        actor=actor,
        actor_name_override=actor_name_override,
        from_value=old_status,
        to_value=decision,
        notes=est.consent_remarks,
    )
    return est


# ---------------------------------------------------------------------------
# Stage 7: Head Office Technical Approval
# ---------------------------------------------------------------------------
def request_technical_approval(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSTechnicalApproval:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    settings = get_or_create_settings(db)

    cat = payload["change_category"]
    if cat not in ("CHILD_PART", "SOFTWARE_UPDATE", "ASSEMBLY_REPLACEMENT"):
        raise HTTPException(status_code=422, detail="Invalid technical change category")
    _require_fk(db, User, payload.get("approver_id"), "HO approver")

    now = now_utc()
    due = compute_deadline(now, hours=settings.ho_approval_target_hours, settings=settings)
    app_no = _generate_doc_no(
        db, "vs_ho_tech_approval", "HOA-", "HO Technical Approval", "Sequence for Head Office Technical Approvals"
    )
    rec = VSTechnicalApproval(
        approval_no=app_no,
        complaint_id=complaint_id,
        change_category=cat,
        proposed_repair=payload["proposed_repair"].strip(),
        technical_reason=payload["technical_reason"].strip(),
        supporting_rca_evidence=list(payload.get("supporting_rca_evidence") or []),
        requested_by_id=current_user.id,
        approver_id=payload.get("approver_id"),
        decision="PENDING",
        target_due_at=due,
    )
    db.add(rec)
    db.flush()

    br.workflow_stage = "HO_TECHNICAL_APPROVAL"
    if rec.approver_id:
        br.current_owner_id = rec.approver_id
        notify_users(
            db,
            [rec.approver_id],
            f"HO Technical Approval {rec.approval_no} ({cat}) requested for {complaint.complaint_no} (24h SLA).",
            title="HO Approval Requested",
        )
    br.next_action = f"HO Technical Decision for {rec.approval_no}"
    br.next_action_due_at = due

    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSTechnicalApproval",
        entity_id=rec.id,
        action="HO_APPROVAL_REQUESTED",
        actor=current_user,
        to_value="PENDING",
        notes=f"{cat}: {rec.proposed_repair}",
    )
    return rec


def decide_technical_approval(
    db: Session,
    approval_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSTechnicalApproval:
    rec = db.get(VSTechnicalApproval, approval_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Technical approval request not found")
    decision = payload["decision"]
    if decision not in ("APPROVED", "REJECTED"):
        raise HTTPException(status_code=422, detail="Decision must be APPROVED or REJECTED")

    old = rec.decision
    rec.decision = decision
    rec.approver_id = current_user.id
    rec.comments = payload.get("comments")
    rec.decided_at = now_utc()
    br = get_breakdown_by_complaint(db, rec.complaint_id)
    if br and decision == "APPROVED":
        br.workflow_stage = "PARTS_CHECK_RESERVATION"
        br.next_action = "Check inventory & reserve spare parts against VIN"
        br.next_action_due_at = None
    db.flush()

    log_audit(
        db,
        complaint_id=rec.complaint_id,
        breakdown_request_id=br.id if br else None,
        entity_type="VSTechnicalApproval",
        entity_id=rec.id,
        action="HO_APPROVAL_DECIDED",
        actor=current_user,
        from_value=old,
        to_value=decision,
        notes=rec.comments,
    )
    return rec


# ---------------------------------------------------------------------------
# Stage 8 & 9: Parts Reservation, Sourcing & Dispatch Tracking
# ---------------------------------------------------------------------------
def check_and_reserve_parts(
    db: Session,
    complaint_id: int,
    items: list[dict[str, Any]],
    current_user: User,
) -> tuple[list[VSPartReservation], list[VSPartSourcingRequest]]:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    settings = get_or_create_settings(db)

    reservations: list[VSPartReservation] = []
    sourcing_requests: list[VSPartSourcingRequest] = []
    any_shortage = False

    for req in items:
        item_id = int(req["inv_item_id"])
        inv_item = db.get(InvItem, item_id)
        if not inv_item:
            raise HTTPException(status_code=404, detail=f"Inventory item {item_id} not found")
        qty_req = float(req["qty_required"])
        if qty_req <= 0:
            raise HTTPException(status_code=422, detail="qty_required must be positive")
        store_id = req.get("store_id")
        _require_fk(db, InvStore, store_id, "inventory store")
        _require_fk(db, User, req.get("sourcing_owner_id"), "sourcing owner")

        bal_query = db.query(InvStockBalance).filter(InvStockBalance.item_id == item_id)
        if store_id:
            bal_query = bal_query.filter(InvStockBalance.store_id == store_id)
        bind = db.get_bind()
        if bind is not None and bind.dialect.name != "sqlite":
            bal_query = bal_query.with_for_update()
        balances = bal_query.order_by(InvStockBalance.id.asc()).all()

        remaining = qty_req
        total_reserved = 0.0
        primary_store = store_id
        primary_loc = None
        primary_bin = None

        for bal in balances:
            free = max(0.0, float(bal.qty or 0) - float(bal.reserved_qty or 0))
            if free <= 0:
                continue
            take = min(free, remaining)
            bal.reserved_qty = float(bal.reserved_qty or 0) + take
            remaining -= take
            total_reserved += take
            if primary_store is None:
                primary_store = bal.store_id
            if primary_loc is None:
                primary_loc = bal.location_id
            if primary_bin is None:
                primary_bin = bal.bin_id
            db.add(bal)
            if remaining <= 1e-9:
                break

        res_status = "RESERVED" if remaining <= 1e-9 else "SHORTAGE"
        res = VSPartReservation(
            complaint_id=complaint_id,
            vehicle_id=br.vehicle_id,
            vin_chassis_no=br.vin_chassis_no,
            inv_item_id=item_id,
            store_id=primary_store,
            location_id=primary_loc,
            bin_id=primary_bin,
            qty_required=qty_req,
            qty_reserved=round(total_reserved, 4),
            compatibility_verified=bool(req.get("compatibility_verified", True)),
            status=res_status,
            reserved_by_id=current_user.id,
        )
        db.add(res)
        db.flush()
        reservations.append(res)

        if remaining > 1e-9:
            any_shortage = True
            src_no = _generate_doc_no(
                db, "vs_part_sourcing", "SRC-", "Parts Sourcing Request", "Sequence for Vehicle Service Part Sourcing"
            )
            src = VSPartSourcingRequest(
                sourcing_no=src_no,
                complaint_id=complaint_id,
                reservation_id=res.id,
                inv_item_id=item_id,
                qty=round(remaining, 4),
                sourcing_type=req.get("sourcing_type", "PURCHASE"),
                owner_id=req.get("sourcing_owner_id") or current_user.id,
                expected_available_date=req.get("expected_available_date"),
                status="OPEN",
                notes=req.get("notes") or f"Shortage for VIN {br.vin_chassis_no or br.vehicle_reg_no}",
            )
            if req.get("create_inv_pr"):
                pr_no = _generate_doc_no(
                    db, "inv_purchase_request", "PR-", "Purchase Request", "Inventory Purchase Request"
                )
                pr = InvPurchaseRequest(
                    pr_number=pr_no,
                    supplier_id=inv_item.default_supplier_id,
                    requested_by_id=current_user.id,
                    notes=f"Auto-created from Service Job Card {complaint.complaint_no} ({src_no})",
                )
                pr.lines.append(
                    InvPurchaseRequestLine(
                        item_id=item_id,
                        qty=round(remaining, 4),
                        est_unit_price=float(inv_item.purchase_price or 0),
                    )
                )
                db.add(pr)
                db.flush()
                src.inv_purchase_request_id = pr.id
            db.add(src)
            db.flush()
            sourcing_requests.append(src)

    if any_shortage:
        _sync_pause_state(br, bool(settings.sla_pause_on_parts_wait))
        br.workflow_stage = "PARTS_DISPATCH_RECEIPT"
        br.next_action = "Track part sourcing, dispatch & dealer receipt"
    else:
        _sync_pause_state(br, False)
        br.workflow_stage = "REPAIR_IN_PROGRESS"
        br.next_action = "Execute approved repair"

    db.flush()
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSPartReservation",
        entity_id=reservations[0].id if reservations else None,
        action="PARTS_CHECKED_AND_RESERVED",
        actor=current_user,
        to_value=br.workflow_stage,
        notes=f"Reserved {len(reservations)} line(s); shortages={len(sourcing_requests)}",
    )
    return reservations, sourcing_requests


def update_sourcing_request(
    db: Session,
    sourcing_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSPartSourcingRequest:
    src = db.get(VSPartSourcingRequest, sourcing_id)
    if not src:
        raise HTTPException(status_code=404, detail="Sourcing request not found")
    _require_fk(db, User, payload.get("owner_id"), "sourcing owner")

    for field in ("owner_id", "expected_available_date", "status", "notes", "sourcing_type"):
        if field in payload and payload[field] is not None:
            setattr(src, field, payload[field])
    if payload.get("notify_customer_eta"):
        now = now_utc()
        src.customer_updated_at = now
        br = get_breakdown_by_complaint(db, src.complaint_id)
        db.add(
            VSCustomerUpdateLog(
                complaint_id=src.complaint_id,
                breakdown_request_id=br.id if br else None,
                channel="PHONE",
                update_text=payload.get("customer_eta_message")
                or f"Updated part availability ETA: {src.expected_available_date}",
                logged_by_id=current_user.id,
            )
        )
    db.flush()
    return src


def create_or_update_dispatch(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
    *,
    dispatch_id: Optional[int] = None,
) -> VSPartDispatch:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    settings = get_or_create_settings(db)
    now = now_utc()

    if dispatch_id:
        disp = db.get(VSPartDispatch, dispatch_id)
        if not disp or disp.complaint_id != complaint_id:
            raise HTTPException(status_code=404, detail="Dispatch record not found")
    else:
        _require_fk(db, VSPartSourcingRequest, payload.get("sourcing_request_id"), "sourcing request")
        avail_at = ensure_aware(payload.get("part_available_at")) or now
        disp_no = _generate_doc_no(
            db, "vs_part_dispatch", "DSP-", "Parts Dispatch", "Sequence for Service Parts Dispatches"
        )
        disp = VSPartDispatch(
            dispatch_no=disp_no,
            complaint_id=complaint_id,
            sourcing_request_id=payload.get("sourcing_request_id"),
            source_type=payload.get("source_type", "STORES"),
            part_available_at=avail_at,
            target_min_at=compute_deadline(avail_at, hours=settings.dispatch_min_hours, settings=settings),
            target_max_at=compute_deadline(avail_at, hours=settings.dispatch_max_hours, settings=settings),
            qty_dispatched=float(payload.get("qty_dispatched") or 1),
            status="PENDING",
        )
        db.add(disp)

    old_status = disp.status
    for field in (
        "carrier_name",
        "tracking_no",
        "dispatched_at",
        "expected_delivery_at",
        "received_at",
        "qty_dispatched",
        "qty_received",
        "revised_completion_eta",
        "status",
    ):
        if field in payload and payload[field] is not None:
            val = payload[field]
            if field in ("dispatched_at", "expected_delivery_at", "received_at", "revised_completion_eta"):
                val = ensure_aware(val)
            setattr(disp, field, val)

    if disp.status == "DISPATCHED" and not disp.dispatched_at:
        disp.dispatched_at = now
    if disp.status == "RECEIVED" and not disp.received_at:
        disp.received_at = now
        if not disp.qty_received:
            disp.qty_received = disp.qty_dispatched
        _sync_pause_state(br, False)
        br.workflow_stage = "REPAIR_IN_PROGRESS"
        br.next_action = "Perform approved repair (same/next day target)"
        br.next_action_due_at = compute_deadline(now, days=1, settings=settings)

    db.flush()

    if disp.status != old_status and disp.status in ("DISPATCHED", "DELAYED", "RECEIVED"):
        notify_active_service_team(
            db,
            f"Parts Dispatch {disp.dispatch_no} for {complaint.complaint_no} is now {disp.status}.",
            preferred_user_ids=[br.assigned_advisor_id, complaint.assigned_to_id],
            title=f"Part {disp.status.title()}",
        )

    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSPartDispatch",
        entity_id=disp.id,
        action="PARTS_DISPATCH_UPDATED",
        actor=current_user,
        from_value=old_status,
        to_value=disp.status,
        notes=f"Tracking: {disp.tracking_no or '-'}",
    )
    return disp


# ---------------------------------------------------------------------------
# Stage 10: >48h Downtime Support Review & Joint Loaner Approval
# ---------------------------------------------------------------------------
def upsert_downtime_support(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSDowntimeSupportReview:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    now = now_utc()

    rev = db.query(VSDowntimeSupportReview).filter(VSDowntimeSupportReview.complaint_id == complaint_id).first()
    if rev is None:
        rev = VSDowntimeSupportReview(
            complaint_id=complaint_id,
            triggered_at=now,
            status="OPEN",
        )
        db.add(rev)

    for field in (
        "standby_vehicle_assessed",
        "charger_support_assessed",
        "goodwill_assessed",
        "support_details",
        "loaner_requested",
        "next_customer_update_due_at",
        "status",
    ):
        if field in payload and payload[field] is not None:
            val = ensure_aware(payload[field]) if field == "next_customer_update_due_at" else payload[field]
            setattr(rev, field, val)

    if rev.loaner_requested and rev.loaner_status == "NONE":
        rev.loaner_status = "PENDING_JOINT"

    db.flush()
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSDowntimeSupportReview",
        entity_id=rev.id,
        action="DOWNTIME_SUPPORT_UPDATED",
        actor=current_user,
        to_value=f"loaner={rev.loaner_status}",
        notes=rev.support_details,
    )
    return rev


def approve_loaner_jointly(
    db: Session,
    complaint_id: int,
    slot: int,
    decision: str,
    notes: Optional[str],
    current_user: User,
) -> VSDowntimeSupportReview:
    if slot not in (1, 2):
        raise HTTPException(status_code=422, detail="Approver slot must be 1 or 2")
    if decision not in ("APPROVED", "REJECTED"):
        raise HTTPException(status_code=422, detail="Decision must be APPROVED or REJECTED")

    rev = db.query(VSDowntimeSupportReview).filter(VSDowntimeSupportReview.complaint_id == complaint_id).first()
    if not rev:
        raise HTTPException(status_code=404, detail="Downtime support review not initialized")
    rev.loaner_requested = True

    now = now_utc()
    if slot == 1:
        if rev.loaner_approver_2_id == current_user.id:
            raise HTTPException(status_code=409, detail="Joint loaner approval requires two distinct approvers")
        rev.loaner_approver_1_id = current_user.id
        rev.loaner_approved_1_at = now
        rev.loaner_approver_1_notes = notes
    else:
        if rev.loaner_approver_1_id == current_user.id:
            raise HTTPException(status_code=409, detail="Joint loaner approval requires two distinct approvers")
        rev.loaner_approver_2_id = current_user.id
        rev.loaner_approved_2_at = now
        rev.loaner_approver_2_notes = notes

    if decision == "REJECTED":
        rev.loaner_status = "REJECTED"
    elif rev.loaner_approver_1_id and rev.loaner_approver_2_id:
        rev.loaner_status = "APPROVED"
    else:
        rev.loaner_status = "PENDING_JOINT"

    db.flush()
    br = get_breakdown_by_complaint(db, complaint_id)
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id if br else None,
        entity_type="VSDowntimeSupportReview",
        entity_id=rev.id,
        action=f"LOANER_JOINT_SLOT_{slot}_{decision}",
        actor=current_user,
        to_value=rev.loaner_status,
        notes=notes,
    )
    return rev


# ---------------------------------------------------------------------------
# Stage 11: Approved Repair Execution (with Consent & HO Approval Gates)
# ---------------------------------------------------------------------------
def _assert_repair_gates(db: Session, complaint_id: int) -> None:
    wa = db.query(VSWarrantyAssessment).filter(VSWarrantyAssessment.complaint_id == complaint_id).first()
    if wa and wa.decision == "PENDING":
        raise HTTPException(status_code=409, detail="Cannot execute repair while warranty eligibility is PENDING")
    if wa and wa.decision == "NOT_ELIGIBLE":
        est = (
            db.query(VSServiceEstimate)
            .filter(VSServiceEstimate.complaint_id == complaint_id)
            .order_by(VSServiceEstimate.id.desc())
            .first()
        )
        if not est or est.consent_status != "APPROVED":
            raise HTTPException(
                status_code=409,
                detail="Chargeable repair blocked until customer consent on the estimate is APPROVED",
            )

    approvals = (
        db.query(VSTechnicalApproval)
        .filter(VSTechnicalApproval.complaint_id == complaint_id)
        .all()
    )
    for app in approvals:
        if app.decision != "APPROVED":
            raise HTTPException(
                status_code=409,
                detail=f"Repair blocked until Head Office technical approval ({app.approval_no}) is APPROVED",
            )


def upsert_repair_execution(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSRepairExecution:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    _require_fk(db, VSTechnicalApproval, payload.get("technical_approval_id"), "technical approval")
    _require_fk(db, User, payload.get("technician_id"), "technician")
    _require_fk(db, User, payload.get("block_owner_id"), "block owner")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    _assert_repair_gates(db, complaint_id)

    if payload.get("requires_ho_approval"):
        approved_ho = (
            db.query(VSTechnicalApproval)
            .filter(
                VSTechnicalApproval.complaint_id == complaint_id,
                VSTechnicalApproval.decision == "APPROVED",
            )
            .first()
        )
        if not approved_ho:
            raise HTTPException(
                status_code=409,
                detail="Controlled part or software change requires an APPROVED Head Office technical approval",
            )

    outcome = payload.get("outcome", "IN_PROGRESS")
    if outcome == "BLOCKED":
        if not (payload.get("block_reason") and payload.get("block_owner_id") and payload.get("next_action") and payload.get("revised_eta")):
            raise HTTPException(
                status_code=422,
                detail="Blocked repair requires block_reason, block_owner_id, next_action, and revised_eta",
            )

    now = now_utc()
    rep = db.query(VSRepairExecution).filter(VSRepairExecution.complaint_id == complaint_id).first()
    if rep is None:
        rep = VSRepairExecution(
            complaint_id=complaint_id,
            repair_type=payload.get("repair_type") or "REPAIR",
        )
        db.add(rep)

    for field in (
        "technical_approval_id",
        "technician_id",
        "repair_type",
        "repair_sop_code",
        "repair_checklist_answers",
        "parts_and_labor_used",
        "serial_changes",
        "bom_details",
        "software_version_before",
        "software_version_after",
        "test_results",
        "evidence_urls",
        "outcome",
        "block_reason",
        "block_owner_id",
        "next_action",
        "revised_eta",
    ):
        if field in payload and payload[field] is not None:
            val = ensure_aware(payload[field]) if field == "revised_eta" else payload[field]
            setattr(rep, field, val)

    # Sync serial changes to VSVehicleComponent + VSComponentHistory when component_id provided
    for sc in payload.get("serial_changes") or []:
        comp_id = sc.get("vehicle_component_id")
        new_sn = (sc.get("new_serial") or "").strip()
        if comp_id and new_sn:
            comp = db.get(VSVehicleComponent, int(comp_id))
            if comp and comp.serial_number != new_sn:
                old_sn = comp.serial_number
                comp.serial_number = new_sn
                db.add(
                    VSComponentHistory(
                        vehicle_component_id=comp.id,
                        old_serial_number=old_sn,
                        new_serial_number=new_sn,
                        replaced_date=date.today(),
                        reason=sc.get("reason") or f"Repair Execution for {complaint.complaint_no}",
                        replaced_by_id=current_user.id,
                        complaint_id=complaint_id,
                    )
                )

    if outcome == "COMPLETED":
        rep.completed_at = now
        br.workflow_stage = "PDIR_SAFETY_CHECK"
        br.next_action = "Complete PDIR, safety checks & Work Manager sign-off"
        br.next_action_due_at = None
    elif outcome == "BLOCKED":
        br.workflow_stage = "REPAIR_IN_PROGRESS"
        br.current_owner_id = rep.block_owner_id
        br.next_action = rep.next_action
        br.next_action_due_at = rep.revised_eta
        if payload.get("customer_update_text"):
            db.add(
                VSCustomerUpdateLog(
                    complaint_id=complaint_id,
                    breakdown_request_id=br.id,
                    channel="PHONE",
                    update_text=payload["customer_update_text"],
                    next_update_due_at=rep.revised_eta,
                    logged_by_id=current_user.id,
                )
            )
    else:
        br.workflow_stage = "REPAIR_IN_PROGRESS"

    db.flush()
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSRepairExecution",
        entity_id=rep.id,
        action="REPAIR_EXECUTION_UPDATED",
        actor=current_user,
        to_value=rep.outcome,
        notes=rep.block_reason or rep.test_results,
    )
    return rep


# ---------------------------------------------------------------------------
# Stage 12: PDIR, Safety, Charging, Functional & Work Manager Sign-off
# ---------------------------------------------------------------------------
def upsert_pdir_check(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSPDIRCheck:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    _require_fk(db, User, payload.get("interim_8d_approved_by_id"), "interim 8D approver")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    now = now_utc()

    pdir = db.query(VSPDIRCheck).filter(VSPDIRCheck.complaint_id == complaint_id).first()
    existing_pdir = pdir is not None
    if pdir is None:
        pdir = VSPDIRCheck(complaint_id=complaint_id)

    for field in (
        "pdir_checklist",
        "pdir_passed",
        "safety_check_passed",
        "charging_check_passed",
        "functional_check_passed",
        "road_test_mode",
        "road_test_distance_km",
        "road_test_passed",
        "road_test_notes",
        "evidence_urls",
        "work_manager_remarks",
        "interim_8d_required",
        "interim_8d_ref",
        "interim_8d_approved_by_id",
        "release_decision",
    ):
        if field in payload and payload[field] is not None:
            setattr(pdir, field, payload[field])

    if payload.get("sign_off_as_work_manager"):
        pdir.work_manager_id = current_user.id
        pdir.work_manager_signed_at = now

    if pdir.release_decision == "RELEASED":
        checks_ok = (
            pdir.pdir_passed
            and pdir.safety_check_passed
            and pdir.charging_check_passed
            and pdir.functional_check_passed
            and pdir.road_test_passed
        )
        if not checks_ok:
            raise HTTPException(
                status_code=409,
                detail="Cannot release vehicle until PDIR, safety, charging, functional, and road-test/roadside checks pass",
            )
        if not pdir.work_manager_signed_at:
            raise HTTPException(
                status_code=409,
                detail="Work Manager sign-off is required before releasing the vehicle",
            )
        if pdir.interim_8d_required and not (pdir.interim_8d_ref and pdir.interim_8d_approved_by_id):
            raise HTTPException(
                status_code=409,
                detail="Interim 8D reference and approver are required when interim 8D release applies",
            )
        br.workflow_stage = "READY_FOR_DELIVERY"
        br.next_action = "Deliver vehicle, collect acknowledgment & close Job Card"
        br.next_action_due_at = None
    else:
        br.workflow_stage = "PDIR_SAFETY_CHECK"

    if not existing_pdir:
        db.add(pdir)
    db.flush()
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSPDIRCheck",
        entity_id=pdir.id,
        action="PDIR_CHECK_UPDATED",
        actor=current_user,
        to_value=pdir.release_decision,
        notes=pdir.work_manager_remarks,
    )
    return pdir


# ---------------------------------------------------------------------------
# Stage 13: Delivery & Job Card Closure (Preserves existing Status & SMS Flow)
# ---------------------------------------------------------------------------
def deliver_and_close_job_card(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> tuple[VSDeliveryHandover, VSBreakdownRequest]:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = ensure_workflow_for_complaint(db, complaint, current_user)
    now = now_utc()

    pdir = db.query(VSPDIRCheck).filter(VSPDIRCheck.complaint_id == complaint_id).first()
    if not pdir or pdir.release_decision != "RELEASED" or not pdir.work_manager_signed_at:
        raise HTTPException(
            status_code=409,
            detail="PDIR release and Work Manager sign-off must be complete before delivery closure",
        )

    handover = db.query(VSDeliveryHandover).filter(VSDeliveryHandover.complaint_id == complaint_id).first()
    eff_commercial = payload.get("commercial_cleared") if "commercial_cleared" in payload else (handover.commercial_cleared if handover else False)
    eff_cust_ack = payload.get("customer_acknowledged") if "customer_acknowledged" in payload else (handover.customer_acknowledged if handover else False)
    if not eff_commercial:
        raise HTTPException(status_code=409, detail="Commercial clearance is required before closing the Job Card")
    if not eff_cust_ack:
        raise HTTPException(status_code=409, detail="Customer signature or digital acknowledgment is required before closing")

    if handover is None:
        handover = VSDeliveryHandover(
            complaint_id=complaint_id,
            ack_token=secrets.token_urlsafe(24),
        )
        db.add(handover)

    for field in (
        "repair_summary",
        "delivery_odometer_km",
        "delivery_soc_pct",
        "customer_comments",
        "customer_signature_data",
        "customer_acknowledged",
        "commercial_cleared",
        "commercial_clearance_ref",
    ):
        if field in payload and payload[field] is not None:
            setattr(handover, field, payload[field])

    if handover.commercial_cleared and not handover.commercial_cleared_at:
        handover.commercial_cleared_by_id = current_user.id
        handover.commercial_cleared_at = now
    if handover.customer_acknowledged and not handover.customer_acknowledged_at:
        handover.customer_acknowledged_at = now

    handover.delivered_at = ensure_aware(payload.get("delivered_at")) or now
    handover.delivered_by_id = current_user.id

    br.workflow_stage = "JOB_CARD_CLOSED"
    br.is_closed = True
    br.closed_at = now
    br.next_action = "Closed (Linked quality/return actions remain independent)"
    br.next_action_due_at = None

    # Update vehicle service date cleanly; keep VSComplaint.status transitions untouched unless already OTP-verified & RESOLVED
    if complaint.vehicle:
        complaint.vehicle.last_service_date = date.today()
    if complaint.status == ComplaintStatus.RESOLVED and complaint.otp_verified:
        complaint.status = ComplaintStatus.CLOSED
        complaint.closed_at = now
        if handover.repair_summary:
            complaint.resolution_summary = handover.repair_summary

    db.flush()
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSDeliveryHandover",
        entity_id=handover.id,
        action="DELIVERED_AND_WORKFLOW_CLOSED",
        actor=current_user,
        to_value="JOB_CARD_CLOSED",
        notes=handover.commercial_clearance_ref,
    )
    return handover, br


# ---------------------------------------------------------------------------
# Stage 14 & 15: Independent Failed-Part Return, OEM Inspection & RCA/8D
# ---------------------------------------------------------------------------
def create_failed_part_return(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSFailedPartReturn:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    _require_fk(db, Branch, payload.get("dealer_branch_id"), "dealer branch")
    _require_fk(db, InvItem, payload.get("inv_item_id"), "inventory item")
    br = get_breakdown_by_complaint(db, complaint_id)
    settings = get_or_create_settings(db)
    now = now_utc()

    ret_no = _generate_doc_no(
        db, "vs_failed_part_return", "FPR-", "Failed Part Return", "Sequence for Failed Part Returns"
    )
    due = compute_deadline(
        now,
        days=settings.failed_part_return_days,
        settings=settings,
        force_working_days=(settings.failed_part_return_day_type == "WORKING"),
    )
    fpr = VSFailedPartReturn(
        return_no=ret_no,
        complaint_id=complaint_id,
        breakdown_request_id=br.id if br else None,
        vehicle_id=complaint.vehicle_id,
        vin_chassis_no=(br.vin_chassis_no if br else (complaint.vehicle.chassis_number if complaint.vehicle else None)),
        dealer_branch_id=payload.get("dealer_branch_id") or (br.service_center_id if br else None),
        inv_item_id=payload.get("inv_item_id"),
        part_name=payload["part_name"].strip(),
        component_serial_no=payload.get("component_serial_no"),
        failure_remarks=payload["failure_remarks"].strip(),
        photos=list(payload.get("photos") or []),
        rma_number=payload.get("rma_number"),
        due_date=due,
        status="RMA_ISSUED" if payload.get("rma_number") else "OPEN",
    )
    db.add(fpr)
    db.flush()
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id if br else None,
        entity_type="VSFailedPartReturn",
        entity_id=fpr.id,
        action="FAILED_PART_RETURN_CREATED",
        actor=current_user,
        to_value=fpr.return_no,
    )
    return fpr


def update_failed_part_return(
    db: Session,
    return_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSFailedPartReturn:
    fpr = db.get(VSFailedPartReturn, return_id)
    if not fpr:
        raise HTTPException(status_code=404, detail="Failed-part return not found")
    old_status = fpr.status
    for field in ("rma_number", "carrier_name", "tracking_no", "shipped_at", "received_at", "status", "photos", "failure_remarks"):
        if field in payload and payload[field] is not None:
            val = ensure_aware(payload[field]) if field in ("shipped_at", "received_at") else payload[field]
            setattr(fpr, field, val)
    now = now_utc()
    if fpr.status == "SHIPPED" and not fpr.shipped_at:
        fpr.shipped_at = now
    if fpr.status == "RECEIVED" and not fpr.received_at:
        fpr.received_at = now
    db.flush()
    log_audit(
        db,
        complaint_id=fpr.complaint_id,
        breakdown_request_id=fpr.breakdown_request_id,
        entity_type="VSFailedPartReturn",
        entity_id=fpr.id,
        action="FAILED_PART_RETURN_UPDATED",
        actor=current_user,
        from_value=old_status,
        to_value=fpr.status,
    )
    return fpr


def upsert_oem_inspection(
    db: Session,
    return_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSOEMInspection:
    fpr = db.get(VSFailedPartReturn, return_id)
    if not fpr:
        raise HTTPException(status_code=404, detail="Failed-part return not found")
    _require_fk(db, User, payload.get("inspector_id"), "OEM inspector")
    settings = get_or_create_settings(db)
    now = now_utc()
    base = fpr.received_at or now
    due = compute_deadline(
        base,
        days=settings.oem_inspection_working_days,
        settings=settings,
        force_working_days=True,
    )
    insp = db.query(VSOEMInspection).filter(VSOEMInspection.failed_part_return_id == return_id).first()
    if insp is None:
        insp = VSOEMInspection(
            failed_part_return_id=return_id,
            complaint_id=fpr.complaint_id,
            due_date=due,
        )
        db.add(insp)
    for field in ("inspector_id", "inspector_name", "cause_category", "findings", "report_url", "status"):
        if field in payload and payload[field] is not None:
            setattr(insp, field, payload[field])
    if insp.status == "COMPLETED" and not insp.completed_at:
        insp.completed_at = now
        if fpr.status in ("OPEN", "RMA_ISSUED", "SHIPPED", "RECEIVED"):
            fpr.status = "INSPECTED"
    db.flush()
    log_audit(
        db,
        complaint_id=fpr.complaint_id,
        breakdown_request_id=fpr.breakdown_request_id,
        entity_type="VSOEMInspection",
        entity_id=insp.id,
        action="OEM_INSPECTION_UPDATED",
        actor=current_user,
        to_value=insp.status,
        notes=insp.cause_category,
    )
    return insp


def create_rca_8d_action(
    db: Session,
    complaint_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSRCA8DAction:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    _require_fk(db, VSOEMInspection, payload.get("inspection_id"), "OEM inspection")
    _require_fk(db, VSVehicleComponent, payload.get("vehicle_component_id"), "vehicle component")
    _require_fk(db, InvSupplier, payload.get("supplier_id"), "supplier")
    _require_fk(db, User, payload.get("owner_id"), "RCA owner")
    _require_fk(db, User, payload.get("npd_owner_id"), "NPD owner")
    _require_fk(db, User, payload.get("quality_owner_id"), "Quality owner")
    br = get_breakdown_by_complaint(db, complaint_id)
    settings = get_or_create_settings(db)
    now = now_utc()

    severity = payload.get("severity", "MEDIUM")
    if severity not in ("MINOR", "MEDIUM", "MAJOR"):
        raise HTTPException(status_code=422, detail="Severity must be MINOR, MEDIUM, or MAJOR")

    days_map = {
        "MINOR": settings.rca_minor_days,
        "MEDIUM": settings.rca_medium_days,
        "MAJOR": settings.rca_major_days,
    }
    due = compute_deadline(now, days=days_map[severity], settings=settings)
    act_no = _generate_doc_no(db, "vs_rca_8d", "8D-", "RCA/8D Action", "Sequence for Service RCA/8D Actions")

    action = VSRCA8DAction(
        action_no=act_no,
        complaint_id=complaint_id,
        inspection_id=payload.get("inspection_id"),
        vehicle_component_id=payload.get("vehicle_component_id"),
        supplier_id=payload.get("supplier_id"),
        severity=severity,
        containment_action=payload.get("containment_action"),
        root_cause=payload.get("root_cause"),
        corrective_action=payload.get("corrective_action"),
        preventive_action=payload.get("preventive_action"),
        owner_id=payload.get("owner_id") or current_user.id,
        due_date=due,
        evidence_urls=list(payload.get("evidence_urls") or []),
        status="OPEN",
    )
    db.add(action)
    db.flush()

    if payload.get("create_supplier_npd_review"):
        db.add(
            VSSupplierNPDReview(
                rca_action_id=action.id,
                supplier_id=action.supplier_id,
                is_repeat_failure=bool(payload.get("is_repeat_failure", True)),
                npd_owner_id=payload.get("npd_owner_id"),
                quality_owner_id=payload.get("quality_owner_id") or current_user.id,
                status="OPEN",
            )
        )
        db.flush()

    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id if br else None,
        entity_type="VSRCA8DAction",
        entity_id=action.id,
        action="RCA_8D_CREATED",
        actor=current_user,
        to_value=f"{act_no} ({severity})",
    )
    return action


def update_rca_8d_action(
    db: Session,
    action_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSRCA8DAction:
    act = db.get(VSRCA8DAction, action_id)
    if not act:
        raise HTTPException(status_code=404, detail="RCA/8D action not found")
    _require_fk(db, User, payload.get("owner_id"), "RCA owner")
    _require_fk(db, InvSupplier, payload.get("supplier_id"), "supplier")
    old_status = act.status
    now = now_utc()
    for field in (
        "containment_action",
        "root_cause",
        "corrective_action",
        "preventive_action",
        "owner_id",
        "supplier_id",
        "evidence_urls",
        "status",
    ):
        if field in payload and payload[field] is not None:
            setattr(act, field, payload[field])

    if payload.get("approve"):
        act.approved_by_id = current_user.id
        act.approved_at = now
    if act.status == "CLOSED":
        if not act.corrective_action or not act.preventive_action:
            raise HTTPException(
                status_code=409,
                detail="Corrective and preventive actions are required before closing an RCA/8D action",
            )
        if not act.approved_by_id:
            act.approved_by_id = current_user.id
            act.approved_at = now
        act.closed_at = now

    db.flush()
    br = get_breakdown_by_complaint(db, act.complaint_id)
    log_audit(
        db,
        complaint_id=act.complaint_id,
        breakdown_request_id=br.id if br else None,
        entity_type="VSRCA8DAction",
        entity_id=act.id,
        action="RCA_8D_UPDATED",
        actor=current_user,
        from_value=old_status,
        to_value=act.status,
    )
    return act


def upsert_supplier_npd_review(
    db: Session,
    action_id: int,
    payload: dict[str, Any],
    current_user: User,
) -> VSSupplierNPDReview:
    act = db.get(VSRCA8DAction, action_id)
    if not act:
        raise HTTPException(status_code=404, detail="RCA/8D action not found")
    _require_fk(db, InvSupplier, payload.get("supplier_id"), "supplier")
    _require_fk(db, User, payload.get("npd_owner_id"), "NPD owner")
    _require_fk(db, User, payload.get("quality_owner_id"), "Quality owner")
    rev = db.query(VSSupplierNPDReview).filter(VSSupplierNPDReview.rca_action_id == action_id).first()
    if rev is None:
        rev = VSSupplierNPDReview(rca_action_id=action_id, supplier_id=act.supplier_id)
        db.add(rev)

    for field in (
        "supplier_id",
        "is_repeat_failure",
        "npd_owner_id",
        "quality_owner_id",
        "fmea_updated",
        "fmea_ref",
        "capa_closure_verified",
        "notes",
        "status",
    ):
        if field in payload and payload[field] is not None:
            setattr(rev, field, payload[field])

    if rev.status == "CLOSED":
        if not rev.capa_closure_verified:
            raise HTTPException(
                status_code=409,
                detail="CAPA closure verification is required before closing Supplier/NPD review",
            )
        rev.closed_at = now_utc()

    db.flush()
    br = get_breakdown_by_complaint(db, act.complaint_id)
    log_audit(
        db,
        complaint_id=act.complaint_id,
        breakdown_request_id=br.id if br else None,
        entity_type="VSSupplierNPDReview",
        entity_id=rev.id,
        action="SUPPLIER_NPD_UPDATED",
        actor=current_user,
        to_value=rev.status,
        notes=rev.fmea_ref,
    )
    return rev


# ---------------------------------------------------------------------------
# Stage 16: Search, Service Control Tower & Analytics
# ---------------------------------------------------------------------------
def query_control_tower(
    db: Session,
    *,
    search: Optional[str] = None,
    stage: Optional[str] = None,
    filter_flag: Optional[str] = None,
) -> dict[str, Any]:
    now = now_utc()
    settings = get_or_create_settings(db)
    query = db.query(VSBreakdownRequest).order_by(VSBreakdownRequest.created_at.desc())
    if stage:
        query = query.filter(VSBreakdownRequest.workflow_stage == stage)

    if search and search.strip():
        q = f"%{search.strip()}%"
        # Search across VIN, registration, retrofit kit, battery serial, motor serial, request_no, or component serials
        matching_vehicle_ids = [
            r[0]
            for r in db.query(VSVehicleComponent.vehicle_id)
            .filter(VSVehicleComponent.serial_number.ilike(q))
            .distinct()
            .all()
        ]
        conds = [
            VSBreakdownRequest.request_no.ilike(q),
            VSBreakdownRequest.vin_chassis_no.ilike(q),
            VSBreakdownRequest.vehicle_reg_no.ilike(q),
            VSBreakdownRequest.retrofit_kit_no.ilike(q),
            VSBreakdownRequest.battery_serial_no.ilike(q),
            VSBreakdownRequest.motor_serial_no.ilike(q),
            VSBreakdownRequest.customer_name.ilike(q),
        ]
        if matching_vehicle_ids:
            conds.append(VSBreakdownRequest.vehicle_id.in_(matching_vehicle_ids))
        query = query.filter(or_(*conds))

    requests = query.all()

    # Preload repeat complaint vehicle counts
    repeat_vehicle_ids = {
        r[0]
        for r in db.query(VSComplaint.vehicle_id)
        .group_by(VSComplaint.vehicle_id)
        .having(func.count(VSComplaint.id) >= 2)
        .all()
    }
    recurring_components = [
        {
            "component_label": r[0],
            "component_type": r[1],
            "count": r[2],
        }
        for r in db.query(
            VSVehicleComponent.component_label,
            VSVehicleComponent.component_type,
            func.count(VSComplaint.id),
        )
        .join(VSComplaint, VSComplaint.affected_component_id == VSVehicleComponent.id)
        .group_by(VSVehicleComponent.component_label, VSVehicleComponent.component_type)
        .having(func.count(VSComplaint.id) >= 2)
        .all()
    ]

    items: list[dict[str, Any]] = []
    summary = {
        "total_cases": 0,
        "sla_breaches": 0,
        "downtime_over_48h": 0,
        "repeat_complaints": 0,
        "overdue_rca_8d": 0,
        "open_quality_actions": 0,
    }

    for br in requests:
        cid = br.complaint_id
        end_ref = ensure_aware(br.closed_at) or now
        start_ref = ensure_aware(br.downtime_started_at) or now
        downtime_hours = round(max(0.0, (end_ref - start_ref).total_seconds() / 3600.0), 1)
        is_over_48h = downtime_hours > float(settings.downtime_review_hours or 48) and not br.is_closed

        sla_status = compute_sla_status(
            br.next_action_due_at,
            br.closed_at if br.is_closed else None,
            paused=br.sla_paused,
        )

        wa = db.query(VSWarrantyAssessment).filter(VSWarrantyAssessment.complaint_id == cid).first() if cid else None
        est = (
            db.query(VSServiceEstimate).filter(VSServiceEstimate.complaint_id == cid).order_by(VSServiceEstimate.id.desc()).first()
            if cid
            else None
        )
        ho = (
            db.query(VSTechnicalApproval).filter(VSTechnicalApproval.complaint_id == cid).order_by(VSTechnicalApproval.id.desc()).first()
            if cid
            else None
        )
        disp = (
            db.query(VSPartDispatch).filter(VSPartDispatch.complaint_id == cid).order_by(VSPartDispatch.id.desc()).first()
            if cid
            else None
        )
        src = (
            db.query(VSPartSourcingRequest).filter(VSPartSourcingRequest.complaint_id == cid).order_by(VSPartSourcingRequest.id.desc()).first()
            if cid
            else None
        )
        last_upd = (
            db.query(VSCustomerUpdateLog).filter(VSCustomerUpdateLog.complaint_id == cid).order_by(VSCustomerUpdateLog.created_at.desc()).first()
            if cid
            else None
        )
        open_oem = (
            db.query(func.count(VSOEMEscalation.id))
            .filter(VSOEMEscalation.complaint_id == cid, VSOEMEscalation.status != "CLOSED")
            .scalar()
            if cid
            else 0
        ) or 0
        open_fpr = (
            db.query(func.count(VSFailedPartReturn.id))
            .filter(VSFailedPartReturn.complaint_id == cid, VSFailedPartReturn.status != "CLOSED")
            .scalar()
            if cid
            else 0
        ) or 0
        open_rca = (
            db.query(func.count(VSRCA8DAction.id))
            .filter(VSRCA8DAction.complaint_id == cid, VSRCA8DAction.status != "CLOSED")
            .scalar()
            if cid
            else 0
        ) or 0
        overdue_rca = (
            db.query(func.count(VSRCA8DAction.id))
            .filter(
                VSRCA8DAction.complaint_id == cid,
                VSRCA8DAction.status != "CLOSED",
                VSRCA8DAction.due_date < now,
            )
            .scalar()
            if cid
            else 0
        ) or 0

        is_repeat = bool(br.vehicle_id and br.vehicle_id in repeat_vehicle_ids)
        open_quality_total = int(open_oem + open_fpr + open_rca)

        part_eta = None
        if disp and disp.revised_completion_eta:
            part_eta = disp.revised_completion_eta.isoformat()
        elif disp and disp.expected_delivery_at:
            part_eta = disp.expected_delivery_at.isoformat()
        elif src and src.expected_available_date:
            part_eta = src.expected_available_date.isoformat()

        row = {
            "breakdown_request_id": br.id,
            "request_no": br.request_no,
            "complaint_id": cid,
            "complaint_no": br.complaint.complaint_no if br.complaint else None,
            "job_card_status": br.complaint.status if br.complaint else None,
            "priority": br.priority,
            "report_channel": br.report_channel,
            "customer_name": br.customer_name,
            "vehicle_reg_no": br.vehicle_reg_no,
            "vin_chassis_no": br.vin_chassis_no,
            "retrofit_kit_no": br.retrofit_kit_no,
            "battery_serial_no": br.battery_serial_no,
            "motor_serial_no": br.motor_serial_no,
            "workflow_stage": br.workflow_stage,
            "current_owner_name": br.current_owner.full_name if br.current_owner else None,
            "next_action": br.next_action,
            "next_action_due_at": br.next_action_due_at,
            "sla_status": sla_status,
            "warranty_decision": wa.decision if wa else None,
            "consent_status": est.consent_status if est else None,
            "ho_approval_decision": ho.decision if ho else None,
            "part_availability": disp.status if disp else (src.status if src else None),
            "part_eta": part_eta,
            "downtime_hours": downtime_hours,
            "is_over_48h": is_over_48h,
            "is_repeat_complaint": is_repeat,
            "latest_customer_update": last_upd.update_text if last_upd else None,
            "latest_customer_update_at": last_upd.created_at if last_upd else None,
            "open_oem_count": open_oem,
            "open_return_count": open_fpr,
            "open_rca_count": open_rca,
            "overdue_rca_count": overdue_rca,
            "is_closed": br.is_closed,
        }

        summary["total_cases"] += 1
        if sla_status == "BREACHED":
            summary["sla_breaches"] += 1
        if is_over_48h:
            summary["downtime_over_48h"] += 1
        if is_repeat:
            summary["repeat_complaints"] += 1
        if overdue_rca > 0:
            summary["overdue_rca_8d"] += 1
        if open_quality_total > 0:
            summary["open_quality_actions"] += 1

        if filter_flag == "SLA_BREACH" and sla_status != "BREACHED":
            continue
        if filter_flag == "DOWNTIME_48H" and not is_over_48h:
            continue
        if filter_flag == "REPEAT" and not is_repeat:
            continue
        if filter_flag == "OVERDUE_RCA" and overdue_rca == 0:
            continue
        if filter_flag == "OPEN_QUALITY" and open_quality_total == 0:
            continue

        items.append(row)

    return {
        "summary": summary,
        "recurring_components": recurring_components,
        "items": items,
    }


# ---------------------------------------------------------------------------
# Disposable Record CRUD Update / Delete Helpers (Business-History Protected)
# ---------------------------------------------------------------------------
def delete_sop_template(db: Session, template_id: int) -> None:
    tpl = db.get(VSDiagnosticSOPTemplate, template_id)
    if not tpl:
        raise HTTPException(status_code=404, detail="SOP template not found")
    in_use = db.query(VSDiagnosticSOPRun.id).filter(VSDiagnosticSOPRun.template_id == template_id).first()
    if in_use:
        raise HTTPException(status_code=409, detail="Cannot delete SOP template referenced by diagnostic runs")
    db.delete(tpl)
    db.flush()


def delete_sop_run(db: Session, run_id: int) -> None:
    run = db.get(VSDiagnosticSOPRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="Diagnostic run not found")
    if run.outcome != "PENDING":
        raise HTTPException(status_code=409, detail="Cannot delete a finalized diagnostic run")
    br = get_breakdown_by_complaint(db, run.complaint_id)
    if br and br.is_closed:
        raise HTTPException(status_code=409, detail="Cannot delete diagnosis for a closed Job Card")
    db.delete(run)
    db.flush()


def delete_fir(db: Session, complaint_id: int) -> None:
    fir = db.query(VSJobCardFIR).filter(VSJobCardFIR.complaint_id == complaint_id).first()
    if not fir:
        raise HTTPException(status_code=404, detail="FIR not found")
    br = get_breakdown_by_complaint(db, complaint_id)
    if br and br.is_closed:
        raise HTTPException(status_code=409, detail="Cannot delete FIR for a closed Job Card")
    db.delete(fir)
    db.flush()


def delete_oem_escalation(db: Session, escalation_id: int) -> None:
    esc = db.get(VSOEMEscalation, escalation_id)
    if not esc:
        raise HTTPException(status_code=404, detail="OEM escalation not found")
    if esc.status != "OPEN" or esc.rca_submitted_at is not None:
        raise HTTPException(status_code=409, detail="Cannot delete OEM escalation once RCA or review has started")
    db.delete(esc)
    db.flush()


def delete_warranty_assessment(db: Session, complaint_id: int) -> None:
    wa = db.query(VSWarrantyAssessment).filter(VSWarrantyAssessment.complaint_id == complaint_id).first()
    if not wa:
        raise HTTPException(status_code=404, detail="Warranty assessment not found")
    if wa.decision != "PENDING":
        raise HTTPException(status_code=409, detail="Cannot delete a decided warranty assessment")
    db.delete(wa)
    db.flush()


def delete_estimate(db: Session, estimate_id: int) -> None:
    est = db.get(VSServiceEstimate, estimate_id)
    if not est:
        raise HTTPException(status_code=404, detail="Estimate not found")
    if est.consent_status in ("APPROVED", "REJECTED"):
        raise HTTPException(status_code=409, detail="Cannot delete an estimate with recorded customer consent")
    db.delete(est)
    db.flush()


def update_technical_approval(
    db: Session, approval_id: int, payload: dict[str, Any], current_user: User
) -> VSTechnicalApproval:
    rec = db.get(VSTechnicalApproval, approval_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Technical approval request not found")
    if rec.decision != "PENDING":
        raise HTTPException(status_code=409, detail="Cannot modify a decided technical approval")
    _require_fk(db, User, payload.get("approver_id"), "HO approver")
    for field in ("change_category", "proposed_repair", "technical_reason", "supporting_rca_evidence", "approver_id"):
        if field in payload and payload[field] is not None:
            setattr(rec, field, payload[field])
    db.flush()
    br = get_breakdown_by_complaint(db, rec.complaint_id)
    log_audit(
        db,
        complaint_id=rec.complaint_id,
        breakdown_request_id=br.id if br else None,
        entity_type="VSTechnicalApproval",
        entity_id=rec.id,
        action="HO_APPROVAL_UPDATED",
        actor=current_user,
    )
    return rec


def delete_technical_approval(db: Session, approval_id: int) -> None:
    rec = db.get(VSTechnicalApproval, approval_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Technical approval request not found")
    if rec.decision != "PENDING":
        raise HTTPException(status_code=409, detail="Cannot delete a decided technical approval")
    db.delete(rec)
    db.flush()


def release_and_delete_reservation(db: Session, reservation_id: int) -> None:
    res = db.get(VSPartReservation, reservation_id)
    if not res:
        raise HTTPException(status_code=404, detail="Part reservation not found")
    if res.status == "ISSUED" or res.inv_issue_id is not None:
        raise HTTPException(status_code=409, detail="Cannot delete a part reservation already posted to an inventory issue")
    if float(res.qty_reserved or 0) > 0:
        bal_q = db.query(InvStockBalance).filter(InvStockBalance.item_id == res.inv_item_id)
        if res.store_id:
            bal_q = bal_q.filter(InvStockBalance.store_id == res.store_id)
        remaining = float(res.qty_reserved)
        for bal in bal_q.order_by(InvStockBalance.id.asc()).all():
            if remaining <= 0:
                break
            cur_res = float(bal.reserved_qty or 0)
            if cur_res <= 0:
                continue
            rel = min(cur_res, remaining)
            bal.reserved_qty = max(0.0, cur_res - rel)
            remaining -= rel
            db.add(bal)
    db.delete(res)
    db.flush()


def delete_sourcing_request(db: Session, sourcing_id: int) -> None:
    src = db.get(VSPartSourcingRequest, sourcing_id)
    if not src:
        raise HTTPException(status_code=404, detail="Sourcing request not found")
    if src.status in ("AVAILABLE",) or src.inv_purchase_request_id is not None:
        raise HTTPException(status_code=409, detail="Cannot delete sourcing request linked to a Purchase Request or already fulfilled")
    db.delete(src)
    db.flush()


def delete_part_dispatch(db: Session, complaint_id: int, dispatch_id: int) -> None:
    disp = db.get(VSPartDispatch, dispatch_id)
    if not disp or disp.complaint_id != complaint_id:
        raise HTTPException(status_code=404, detail="Dispatch record not found")
    if disp.status != "PENDING":
        raise HTTPException(status_code=409, detail="Cannot delete dispatch once dispatched or received")
    db.delete(disp)
    db.flush()


def delete_downtime_support(db: Session, complaint_id: int) -> None:
    rev = db.query(VSDowntimeSupportReview).filter(VSDowntimeSupportReview.complaint_id == complaint_id).first()
    if not rev:
        raise HTTPException(status_code=404, detail="Downtime support review not found")
    if rev.loaner_status == "APPROVED":
        raise HTTPException(status_code=409, detail="Cannot delete downtime support review with an approved loaner")
    db.delete(rev)
    db.flush()


def delete_repair_execution(db: Session, complaint_id: int) -> None:
    rep = db.query(VSRepairExecution).filter(VSRepairExecution.complaint_id == complaint_id).first()
    if not rep:
        raise HTTPException(status_code=404, detail="Repair execution record not found")
    if rep.outcome == "COMPLETED":
        raise HTTPException(status_code=409, detail="Cannot delete a completed repair execution")
    db.delete(rep)
    db.flush()


def delete_pdir_check(db: Session, complaint_id: int) -> None:
    pdir = db.query(VSPDIRCheck).filter(VSPDIRCheck.complaint_id == complaint_id).first()
    if not pdir:
        raise HTTPException(status_code=404, detail="PDIR check not found")
    if pdir.release_decision == "RELEASED":
        raise HTTPException(status_code=409, detail="Cannot delete a released PDIR check")
    db.delete(pdir)
    db.flush()


def update_delivery_handover(
    db: Session, complaint_id: int, payload: dict[str, Any], current_user: User
) -> VSDeliveryHandover:
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = get_breakdown_by_complaint(db, complaint_id)
    if br and br.is_closed:
        raise HTTPException(status_code=409, detail="Cannot edit delivery handover after Job Card closure")
    handover = db.query(VSDeliveryHandover).filter(VSDeliveryHandover.complaint_id == complaint_id).first()
    if handover is None:
        handover = VSDeliveryHandover(complaint_id=complaint_id, ack_token=secrets.token_urlsafe(24))
        db.add(handover)
    for field in (
        "repair_summary",
        "delivery_odometer_km",
        "delivery_soc_pct",
        "customer_comments",
        "customer_signature_data",
        "customer_acknowledged",
        "commercial_cleared",
        "commercial_clearance_ref",
    ):
        if field in payload and payload[field] is not None:
            setattr(handover, field, payload[field])
    db.flush()
    log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id if br else None,
        entity_type="VSDeliveryHandover",
        entity_id=handover.id,
        action="DELIVERY_DRAFT_UPDATED",
        actor=current_user,
    )
    return handover


def delete_delivery_handover(db: Session, complaint_id: int) -> None:
    br = get_breakdown_by_complaint(db, complaint_id)
    if br and br.is_closed:
        raise HTTPException(status_code=409, detail="Cannot delete delivery handover of a closed Job Card")
    handover = db.query(VSDeliveryHandover).filter(VSDeliveryHandover.complaint_id == complaint_id).first()
    if not handover:
        raise HTTPException(status_code=404, detail="Delivery handover not found")
    db.delete(handover)
    db.flush()


def delete_failed_part_return(db: Session, return_id: int) -> None:
    fpr = db.get(VSFailedPartReturn, return_id)
    if not fpr:
        raise HTTPException(status_code=404, detail="Failed-part return not found")
    if fpr.status in ("SHIPPED", "RECEIVED", "INSPECTED", "CLOSED"):
        raise HTTPException(status_code=409, detail="Cannot delete failed-part return after shipment, inspection, or closure")
    if fpr.inspection and fpr.inspection.status == "COMPLETED":
        raise HTTPException(status_code=409, detail="Cannot delete failed-part return with a completed OEM inspection")
    db.delete(fpr)
    db.flush()


def delete_rca_8d_action(db: Session, action_id: int) -> None:
    act = db.get(VSRCA8DAction, action_id)
    if not act:
        raise HTTPException(status_code=404, detail="RCA/8D action not found")
    if act.status == "CLOSED" or act.approved_at is not None:
        raise HTTPException(status_code=409, detail="Cannot delete an approved or closed RCA/8D action")
    if act.supplier_npd_review and act.supplier_npd_review.status == "CLOSED":
        raise HTTPException(status_code=409, detail="Cannot delete RCA/8D action with a closed Supplier/NPD review")
    db.delete(act)
    db.flush()
