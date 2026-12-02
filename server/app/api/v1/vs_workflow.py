"""FastAPI endpoints for the 16-stage Konwert India Motors Breakdown, Warranty, Repair, Delivery & Quality Workflow."""

from __future__ import annotations

from pathlib import Path
from typing import Any, List, Optional
import uuid

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.models.vehicle_service import VSComplaint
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
    VSSupplierNPDReview,
    VSTechnicalApproval,
    VSWarrantyAssessment,
    VSWorkflowAuditLog,
    VSWorkflowSLAAlert,
)
from app.schemas.vs_breakdown_workflow import (
    VSBreakdownRequestCreate,
    VSBreakdownRequestOut,
    VSBreakdownRequestUpdate,
    VSControlTowerOut,
    VSCreateJobCardResponse,
    VSCustomerUpdateCreate,
    VSCustomerUpdateOut,
    VSDeliveryHandoverOut,
    VSDeliveryHandoverSave,
    VSDiagnosticSOPDecide,
    VSDiagnosticSOPRunOut,
    VSDiagnosticSOPRunSave,
    VSDiagnosticSOPTemplateCreate,
    VSDiagnosticSOPTemplateOut,
    VSDiagnosticSOPTemplateUpdate,
    VSDowntimeSupportReviewOut,
    VSDowntimeSupportSave,
    VSEstimateConsentSave,
    VSEstimateSave,
    VSFailedPartReturnCreate,
    VSFailedPartReturnOut,
    VSFailedPartReturnUpdate,
    VSJobCardFIRCreate,
    VSJobCardFIROut,
    VSLoanerJointApprovalIn,
    VSOEMEscalationOut,
    VSOEMEscalationSave,
    VSOEMInspectionOut,
    VSOEMInspectionSave,
    VSPDIRCheckOut,
    VSPDIRCheckSave,
    VSPartCheckReserveRequest,
    VSPartDispatchOut,
    VSPartDispatchSave,
    VSPartReservationOut,
    VSPartSourcingRequestOut,
    VSPartSourcingUpdate,
    VSRCA8DActionOut,
    VSRCA8DCreate,
    VSRCA8DUpdate,
    VSRepairExecutionOut,
    VSRepairExecutionSave,
    VSServiceEstimateOut,
    VSSupplierNPDReviewOut,
    VSSupplierNPDReviewSave,
    VSTechnicalApprovalCreate,
    VSTechnicalApprovalDecide,
    VSTechnicalApprovalOut,
    VSTechnicalApprovalUpdate,
    VSWarrantyAssessmentOut,
    VSWarrantySave,
    VSWorkflowAuditLogOut,
    VSWorkflowCaseOut,
    VSWorkflowSLAAlertOut,
    VSWorkflowSettingsOut,
    VSWorkflowSettingsSave,
)
from app.services import vs_sla_monitor, vs_workflow_service as svc


router = APIRouter(prefix="/vehicle-service/workflow", tags=["vehicle-service-workflow"])
WF_UPLOADS_DIR = Path(__file__).resolve().parents[3] / "uploads" / "vehicle_service" / "workflow"
ALLOWED_WF_EXTS = {
    ".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".mov", ".webm", ".csv", ".xlsx", ".txt", ".log", ".json", ".doc", ".docx"
}


# ---------------------------------------------------------------------------
# Output Formatters
# ---------------------------------------------------------------------------
def _fmt_br(br: VSBreakdownRequest) -> VSBreakdownRequestOut:
    return VSBreakdownRequestOut(
        id=br.id,
        request_no=br.request_no,
        report_channel=br.report_channel,
        priority=br.priority,
        customer_application_id=br.customer_application_id,
        service_center_id=br.service_center_id,
        service_center_name=br.service_center.name if br.service_center else None,
        vehicle_id=br.vehicle_id,
        kit_id=br.kit_id,
        complaint_id=br.complaint_id,
        complaint_no=br.complaint.complaint_no if br.complaint else None,
        assigned_advisor_id=br.assigned_advisor_id,
        assigned_advisor_name=br.assigned_advisor.full_name if br.assigned_advisor else None,
        current_owner_id=br.current_owner_id,
        current_owner_name=br.current_owner.full_name if br.current_owner else None,
        customer_name=br.customer_name,
        customer_phone=br.customer_phone,
        reported_by_name=br.reported_by_name,
        reported_by_phone=br.reported_by_phone,
        vin_chassis_no=br.vin_chassis_no,
        vehicle_reg_no=br.vehicle_reg_no,
        retrofit_kit_no=br.retrofit_kit_no,
        battery_serial_no=br.battery_serial_no,
        motor_serial_no=br.motor_serial_no,
        breakdown_at=br.breakdown_at,
        breakdown_location=br.breakdown_location,
        gps_latitude=br.gps_latitude,
        gps_longitude=br.gps_longitude,
        odometer_km=br.odometer_km,
        battery_soc_pct=br.battery_soc_pct,
        voc_description=br.voc_description,
        evidence_urls=br.evidence_urls or [],
        response_timer_started_at=br.response_timer_started_at,
        downtime_started_at=br.downtime_started_at,
        workflow_stage=br.workflow_stage,
        next_action=br.next_action,
        next_action_due_at=br.next_action_due_at,
        sla_paused=br.sla_paused,
        is_closed=br.is_closed,
        closed_at=br.closed_at,
        created_at=br.created_at,
        updated_at=br.updated_at,
    )


def _fmt_fir(fir: VSJobCardFIR) -> VSJobCardFIROut:
    return VSJobCardFIROut(
        id=fir.id,
        complaint_id=fir.complaint_id,
        breakdown_request_id=fir.breakdown_request_id,
        technician_id=fir.technician_id,
        technician_name=fir.technician.full_name if fir.technician else None,
        service_mode=fir.service_mode,
        initial_observations=fir.initial_observations,
        odometer_km=fir.odometer_km,
        battery_soc_pct=fir.battery_soc_pct,
        fault_codes=fir.fault_codes or [],
        evidence_urls=fir.evidence_urls or [],
        target_due_at=fir.target_due_at,
        completed_at=fir.completed_at,
        sla_status=fir.sla_status,
        created_at=fir.created_at,
        updated_at=fir.updated_at,
    )


def _fmt_sop_run(run: VSDiagnosticSOPRun) -> VSDiagnosticSOPRunOut:
    return VSDiagnosticSOPRunOut(
        id=run.id,
        complaint_id=run.complaint_id,
        template_id=run.template_id,
        sop_code=run.sop_code,
        sop_version=run.sop_version,
        technician_id=run.technician_id,
        technician_name=run.technician.full_name if run.technician else None,
        checklist_answers=run.checklist_answers or {},
        test_results=run.test_results,
        observations=run.observations,
        evidence_urls=run.evidence_urls or [],
        target_due_at=run.target_due_at,
        completed_at=run.completed_at,
        outcome=run.outcome,
        is_complete=run.is_complete,
        created_at=run.created_at,
        updated_at=run.updated_at,
    )


def _fmt_oem(esc: VSOEMEscalation) -> VSOEMEscalationOut:
    return VSOEMEscalationOut(
        id=esc.id,
        escalation_no=esc.escalation_no,
        complaint_id=esc.complaint_id,
        breakdown_request_id=esc.breakdown_request_id,
        vehicle_id=esc.vehicle_id,
        diagnosis_run_id=esc.diagnosis_run_id,
        oem_owner_id=esc.oem_owner_id,
        oem_owner_name=esc.oem_owner.full_name if esc.oem_owner else None,
        oem_contact_name=esc.oem_contact_name,
        oem_contact_email=esc.oem_contact_email,
        investigation_evidence=esc.investigation_evidence or [],
        preliminary_cause=esc.preliminary_cause,
        initial_rca_summary=esc.initial_rca_summary,
        escalated_at=esc.escalated_at,
        due_at=esc.due_at,
        same_day_due_date=esc.same_day_due_date,
        rca_submitted_at=esc.rca_submitted_at,
        next_decision_note=esc.next_decision_note,
        status=esc.status,
        created_at=esc.created_at,
        updated_at=esc.updated_at,
    )


def _fmt_warranty(wa: VSWarrantyAssessment) -> VSWarrantyAssessmentOut:
    return VSWarrantyAssessmentOut(
        id=wa.id,
        complaint_id=wa.complaint_id,
        vehicle_id=wa.vehicle_id,
        affected_component_id=wa.affected_component_id,
        kit_id=wa.kit_id,
        bom_reference=wa.bom_reference,
        checklist_answers=wa.checklist_answers or {},
        decision=wa.decision,
        decision_reason=wa.decision_reason,
        approver_id=wa.approver_id,
        approver_name=wa.approver.full_name if wa.approver else None,
        decided_at=wa.decided_at,
        pending_owner_id=wa.pending_owner_id,
        pending_owner_name=wa.pending_owner.full_name if wa.pending_owner else None,
        pending_due_at=wa.pending_due_at,
        supporting_docs=wa.supporting_docs or [],
        oem_warranty_auth_requested_at=wa.oem_warranty_auth_requested_at,
        oem_warranty_auth_status=wa.oem_warranty_auth_status,
        oem_warranty_auth_ref=wa.oem_warranty_auth_ref,
        target_due_at=wa.target_due_at,
        created_at=wa.created_at,
        updated_at=wa.updated_at,
    )


def _fmt_ho(ho: VSTechnicalApproval) -> VSTechnicalApprovalOut:
    return VSTechnicalApprovalOut(
        id=ho.id,
        approval_no=ho.approval_no,
        complaint_id=ho.complaint_id,
        change_category=ho.change_category,
        proposed_repair=ho.proposed_repair,
        technical_reason=ho.technical_reason,
        supporting_rca_evidence=ho.supporting_rca_evidence or [],
        requested_by_id=ho.requested_by_id,
        requested_by_name=ho.requested_by.full_name if ho.requested_by else None,
        approver_id=ho.approver_id,
        approver_name=ho.approver.full_name if ho.approver else None,
        decision=ho.decision,
        comments=ho.comments,
        target_due_at=ho.target_due_at,
        decided_at=ho.decided_at,
        created_at=ho.created_at,
        updated_at=ho.updated_at,
    )


def _fmt_res(r: VSPartReservation) -> VSPartReservationOut:
    return VSPartReservationOut(
        id=r.id,
        complaint_id=r.complaint_id,
        vehicle_id=r.vehicle_id,
        vin_chassis_no=r.vin_chassis_no,
        inv_item_id=r.inv_item_id,
        item_sku=r.item.sku if r.item else None,
        item_name=r.item.name if r.item else None,
        store_id=r.store_id,
        store_name=r.store.name if r.store else None,
        location_id=r.location_id,
        bin_id=r.bin_id,
        qty_required=r.qty_required,
        qty_reserved=r.qty_reserved,
        compatibility_verified=r.compatibility_verified,
        inv_issue_id=r.inv_issue_id,
        status=r.status,
        created_at=r.created_at,
        updated_at=r.updated_at,
    )


def _fmt_src(s: VSPartSourcingRequest) -> VSPartSourcingRequestOut:
    return VSPartSourcingRequestOut(
        id=s.id,
        sourcing_no=s.sourcing_no,
        complaint_id=s.complaint_id,
        reservation_id=s.reservation_id,
        inv_item_id=s.inv_item_id,
        item_sku=s.item.sku if s.item else None,
        item_name=s.item.name if s.item else None,
        qty=s.qty,
        sourcing_type=s.sourcing_type,
        inv_purchase_request_id=s.inv_purchase_request_id,
        owner_id=s.owner_id,
        owner_name=s.owner.full_name if s.owner else None,
        expected_available_date=s.expected_available_date,
        customer_updated_at=s.customer_updated_at,
        status=s.status,
        notes=s.notes,
        created_at=s.created_at,
        updated_at=s.updated_at,
    )


def _fmt_downtime(d: VSDowntimeSupportReview) -> VSDowntimeSupportReviewOut:
    return VSDowntimeSupportReviewOut(
        id=d.id,
        complaint_id=d.complaint_id,
        triggered_at=d.triggered_at,
        standby_vehicle_assessed=d.standby_vehicle_assessed,
        charger_support_assessed=d.charger_support_assessed,
        goodwill_assessed=d.goodwill_assessed,
        support_details=d.support_details,
        loaner_requested=d.loaner_requested,
        loaner_status=d.loaner_status,
        loaner_approver_1_id=d.loaner_approver_1_id,
        loaner_approver_1_name=d.approver_1.full_name if d.approver_1 else None,
        loaner_approved_1_at=d.loaner_approved_1_at,
        loaner_approver_1_notes=d.loaner_approver_1_notes,
        loaner_approver_2_id=d.loaner_approver_2_id,
        loaner_approver_2_name=d.approver_2.full_name if d.approver_2 else None,
        loaner_approved_2_at=d.loaner_approved_2_at,
        loaner_approver_2_notes=d.loaner_approver_2_notes,
        next_customer_update_due_at=d.next_customer_update_due_at,
        status=d.status,
        created_at=d.created_at,
        updated_at=d.updated_at,
    )


def _fmt_repair(r: VSRepairExecution) -> VSRepairExecutionOut:
    return VSRepairExecutionOut(
        id=r.id,
        complaint_id=r.complaint_id,
        technical_approval_id=r.technical_approval_id,
        technician_id=r.technician_id,
        technician_name=r.technician.full_name if r.technician else None,
        repair_type=r.repair_type,
        repair_sop_code=r.repair_sop_code,
        repair_checklist_answers=r.repair_checklist_answers or {},
        parts_and_labor_used=r.parts_and_labor_used or [],
        serial_changes=r.serial_changes or [],
        bom_details=r.bom_details,
        software_version_before=r.software_version_before,
        software_version_after=r.software_version_after,
        test_results=r.test_results,
        evidence_urls=r.evidence_urls or [],
        outcome=r.outcome,
        block_reason=r.block_reason,
        block_owner_id=r.block_owner_id,
        block_owner_name=r.block_owner.full_name if r.block_owner else None,
        next_action=r.next_action,
        revised_eta=r.revised_eta,
        target_due_at=r.target_due_at,
        completed_at=r.completed_at,
        created_at=r.created_at,
        updated_at=r.updated_at,
    )


def _fmt_pdir(p: VSPDIRCheck) -> VSPDIRCheckOut:
    return VSPDIRCheckOut(
        id=p.id,
        complaint_id=p.complaint_id,
        pdir_checklist=p.pdir_checklist or {},
        pdir_passed=p.pdir_passed,
        safety_check_passed=p.safety_check_passed,
        charging_check_passed=p.charging_check_passed,
        functional_check_passed=p.functional_check_passed,
        road_test_mode=p.road_test_mode,
        road_test_distance_km=p.road_test_distance_km,
        road_test_passed=p.road_test_passed,
        road_test_notes=p.road_test_notes,
        evidence_urls=p.evidence_urls or [],
        work_manager_id=p.work_manager_id,
        work_manager_name=p.work_manager.full_name if p.work_manager else None,
        work_manager_signed_at=p.work_manager_signed_at,
        work_manager_remarks=p.work_manager_remarks,
        interim_8d_required=p.interim_8d_required,
        interim_8d_ref=p.interim_8d_ref,
        interim_8d_approved_by_id=p.interim_8d_approved_by_id,
        release_decision=p.release_decision,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


def _fmt_fpr(f: VSFailedPartReturn) -> VSFailedPartReturnOut:
    return VSFailedPartReturnOut(
        id=f.id,
        return_no=f.return_no,
        complaint_id=f.complaint_id,
        breakdown_request_id=f.breakdown_request_id,
        vehicle_id=f.vehicle_id,
        vin_chassis_no=f.vin_chassis_no,
        dealer_branch_id=f.dealer_branch_id,
        dealer_branch_name=f.dealer_branch.name if f.dealer_branch else None,
        inv_item_id=f.inv_item_id,
        part_name=f.part_name,
        component_serial_no=f.component_serial_no,
        failure_remarks=f.failure_remarks,
        photos=f.photos or [],
        rma_number=f.rma_number,
        carrier_name=f.carrier_name,
        tracking_no=f.tracking_no,
        due_date=f.due_date,
        shipped_at=f.shipped_at,
        received_at=f.received_at,
        status=f.status,
        inspection=VSOEMInspectionOut.model_validate(f.inspection) if f.inspection else None,
        created_at=f.created_at,
        updated_at=f.updated_at,
    )


def _fmt_npd(n: VSSupplierNPDReview) -> VSSupplierNPDReviewOut:
    return VSSupplierNPDReviewOut(
        id=n.id,
        rca_action_id=n.rca_action_id,
        supplier_id=n.supplier_id,
        is_repeat_failure=n.is_repeat_failure,
        npd_owner_id=n.npd_owner_id,
        npd_owner_name=n.npd_owner.full_name if n.npd_owner else None,
        quality_owner_id=n.quality_owner_id,
        quality_owner_name=n.quality_owner.full_name if n.quality_owner else None,
        fmea_updated=n.fmea_updated,
        fmea_ref=n.fmea_ref,
        capa_closure_verified=n.capa_closure_verified,
        notes=n.notes,
        closed_at=n.closed_at,
        status=n.status,
        created_at=n.created_at,
        updated_at=n.updated_at,
    )


def _fmt_rca(a: VSRCA8DAction) -> VSRCA8DActionOut:
    return VSRCA8DActionOut(
        id=a.id,
        action_no=a.action_no,
        complaint_id=a.complaint_id,
        inspection_id=a.inspection_id,
        vehicle_component_id=a.vehicle_component_id,
        supplier_id=a.supplier_id,
        supplier_name=a.supplier.name if a.supplier else None,
        severity=a.severity,
        containment_action=a.containment_action,
        root_cause=a.root_cause,
        corrective_action=a.corrective_action,
        preventive_action=a.preventive_action,
        owner_id=a.owner_id,
        owner_name=a.owner.full_name if a.owner else None,
        due_date=a.due_date,
        evidence_urls=a.evidence_urls or [],
        approved_by_id=a.approved_by_id,
        approved_by_name=a.approved_by.full_name if a.approved_by else None,
        approved_at=a.approved_at,
        closed_at=a.closed_at,
        status=a.status,
        supplier_npd_review=_fmt_npd(a.supplier_npd_review) if a.supplier_npd_review else None,
        created_at=a.created_at,
        updated_at=a.updated_at,
    )


def _fmt_cust_upd(u: VSCustomerUpdateLog) -> VSCustomerUpdateOut:
    return VSCustomerUpdateOut(
        id=u.id,
        complaint_id=u.complaint_id,
        breakdown_request_id=u.breakdown_request_id,
        channel=u.channel,
        update_text=u.update_text,
        next_update_due_at=u.next_update_due_at,
        logged_by_id=u.logged_by_id,
        logged_by_name=u.logged_by.full_name if u.logged_by else None,
        created_at=u.created_at,
    )


# ---------------------------------------------------------------------------
# Generic Workflow Evidence Upload
# ---------------------------------------------------------------------------
@router.post("/files/upload")
async def upload_workflow_evidence(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_WF_EXTS:
        raise HTTPException(status_code=400, detail="Unsupported file type")
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(content) > 50 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File size must not exceed 50 MB")

    WF_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{ext}"
    (WF_UPLOADS_DIR / filename).write_bytes(content)
    return {
        "url": f"/uploads/vehicle_service/workflow/{filename}",
        "filename": file.filename or filename,
        "size": len(content),
    }


# ---------------------------------------------------------------------------
# Settings & SOP Templates
# ---------------------------------------------------------------------------
@router.get("/settings", response_model=VSWorkflowSettingsOut)
def get_workflow_settings(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    s = svc.get_or_create_settings(db)
    db.commit()
    db.refresh(s)
    return s


@router.put("/settings", response_model=VSWorkflowSettingsOut)
def update_workflow_settings(
    payload: VSWorkflowSettingsSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    s = svc.get_or_create_settings(db)
    for k, v in payload.model_dump().items():
        setattr(s, k, v)
    s.updated_by_id = current_user.id
    db.commit()
    db.refresh(s)
    return s


@router.get("/sop-templates", response_model=List[VSDiagnosticSOPTemplateOut])
def list_sop_templates(
    active_only: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(VSDiagnosticSOPTemplate).order_by(VSDiagnosticSOPTemplate.code.asc())
    if active_only:
        q = q.filter(VSDiagnosticSOPTemplate.is_active.is_(True))
    return q.all()


@router.post("/sop-templates", response_model=VSDiagnosticSOPTemplateOut, status_code=status.HTTP_201_CREATED)
def create_sop_template(
    payload: VSDiagnosticSOPTemplateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    dup = (
        db.query(VSDiagnosticSOPTemplate)
        .filter(VSDiagnosticSOPTemplate.code == payload.code, VSDiagnosticSOPTemplate.version == payload.version)
        .first()
    )
    if dup:
        raise HTTPException(status_code=409, detail="SOP code and version already exist")
    tpl = VSDiagnosticSOPTemplate(
        code=payload.code.strip(),
        name=payload.name.strip(),
        priority_scope=payload.priority_scope,
        version=payload.version.strip(),
        checklist_schema=[i.model_dump() for i in payload.checklist_schema],
        is_active=payload.is_active,
    )
    db.add(tpl)
    db.commit()
    db.refresh(tpl)
    return tpl


@router.patch("/sop-templates/{template_id}", response_model=VSDiagnosticSOPTemplateOut)
def update_sop_template(
    template_id: int,
    payload: VSDiagnosticSOPTemplateUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tpl = db.get(VSDiagnosticSOPTemplate, template_id)
    if not tpl:
        raise HTTPException(status_code=404, detail="SOP template not found")
    data = payload.model_dump(exclude_unset=True)
    if "checklist_schema" in data and data["checklist_schema"] is not None:
        tpl.checklist_schema = data.pop("checklist_schema")
    for k, v in data.items():
        setattr(tpl, k, v)
    db.commit()
    db.refresh(tpl)
    return tpl


@router.delete("/sop-templates/{template_id}")
def delete_sop_template_endpoint(
    template_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_sop_template(db, template_id)
    db.commit()
    return {"detail": "SOP template deleted"}


# ---------------------------------------------------------------------------
# Stage 1 & 2: Breakdown Requests & FIR/Job Card
# ---------------------------------------------------------------------------
@router.get("/breakdown-requests", response_model=List[VSBreakdownRequestOut])
def list_breakdown_requests(
    stage: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(VSBreakdownRequest).order_by(VSBreakdownRequest.created_at.desc())
    if stage:
        q = q.filter(VSBreakdownRequest.workflow_stage == stage)
    return [_fmt_br(r) for r in q.all()]


@router.post("/breakdown-requests", response_model=VSBreakdownRequestOut, status_code=status.HTTP_201_CREATED)
def create_breakdown_request_endpoint(
    payload: VSBreakdownRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    br = svc.create_breakdown_request(db, payload.model_dump(), current_user)
    db.commit()
    db.refresh(br)
    return _fmt_br(br)


@router.get("/breakdown-requests/{request_id}", response_model=VSBreakdownRequestOut)
def get_breakdown_request_endpoint(
    request_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    br = db.get(VSBreakdownRequest, request_id)
    if not br:
        raise HTTPException(status_code=404, detail="Breakdown Request not found")
    return _fmt_br(br)


@router.patch("/breakdown-requests/{request_id}", response_model=VSBreakdownRequestOut)
def update_breakdown_request_endpoint(
    request_id: int,
    payload: VSBreakdownRequestUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    br = svc.update_breakdown_request(db, request_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(br)
    return _fmt_br(br)


@router.delete("/breakdown-requests/{request_id}")
def delete_breakdown_request_endpoint(
    request_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_breakdown_request(db, request_id)
    db.commit()
    return {"detail": "Breakdown Request deleted"}


@router.post("/breakdown-requests/{request_id}/create-job-card", response_model=VSCreateJobCardResponse, status_code=status.HTTP_201_CREATED)
def create_job_card_and_fir_endpoint(
    request_id: int,
    payload: VSJobCardFIRCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    br, complaint, fir = svc.create_fir_and_job_card(
        db, request_id, payload.model_dump(), current_user, reject_if_linked=True
    )
    db.commit()
    db.refresh(br)
    db.refresh(fir)
    return VSCreateJobCardResponse(
        breakdown_request=_fmt_br(br),
        complaint_id=complaint.id,
        complaint_no=complaint.complaint_no,
        fir=_fmt_fir(fir),
    )


@router.get("/cases/{complaint_id}/fir", response_model=VSJobCardFIROut)
def get_fir_for_complaint(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fir = db.query(VSJobCardFIR).filter(VSJobCardFIR.complaint_id == complaint_id).first()
    if not fir:
        raise HTTPException(status_code=404, detail="FIR not found")
    return _fmt_fir(fir)


@router.put("/cases/{complaint_id}/fir", response_model=VSJobCardFIROut)
def upsert_fir_for_complaint(
    complaint_id: int,
    payload: VSJobCardFIRCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = svc.ensure_workflow_for_complaint(db, complaint, current_user)
    _, _, fir = svc.create_fir_and_job_card(db, br.id, payload.model_dump(), current_user)
    db.commit()
    db.refresh(fir)
    return _fmt_fir(fir)


@router.delete("/cases/{complaint_id}/fir")
def delete_fir_for_complaint(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_fir(db, complaint_id)
    db.commit()
    return {"detail": "FIR deleted"}


# ---------------------------------------------------------------------------
# Case Detail & Stage 3-13 Endpoints
# ---------------------------------------------------------------------------
@router.get("/cases/{complaint_id}", response_model=VSWorkflowCaseOut)
def get_workflow_case(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = svc.ensure_workflow_for_complaint(db, complaint, current_user)
    db.commit()
    db.refresh(br)

    settings = svc.get_or_create_settings(db)
    now = svc.now_utc()
    end_ref = svc.ensure_aware(br.closed_at) or now
    downtime_hours = round(max(0.0, (end_ref - svc.ensure_aware(br.downtime_started_at)).total_seconds() / 3600.0), 1)
    is_over_48h = downtime_hours > float(settings.downtime_review_hours or 48) and not br.is_closed

    fir = db.query(VSJobCardFIR).filter(VSJobCardFIR.complaint_id == complaint_id).first()
    runs = db.query(VSDiagnosticSOPRun).filter(VSDiagnosticSOPRun.complaint_id == complaint_id).order_by(VSDiagnosticSOPRun.id.desc()).all()
    escs = db.query(VSOEMEscalation).filter(VSOEMEscalation.complaint_id == complaint_id).order_by(VSOEMEscalation.id.desc()).all()
    wa = db.query(VSWarrantyAssessment).filter(VSWarrantyAssessment.complaint_id == complaint_id).first()
    ests = db.query(VSServiceEstimate).filter(VSServiceEstimate.complaint_id == complaint_id).order_by(VSServiceEstimate.id.desc()).all()
    hos = db.query(VSTechnicalApproval).filter(VSTechnicalApproval.complaint_id == complaint_id).order_by(VSTechnicalApproval.id.desc()).all()
    res = db.query(VSPartReservation).filter(VSPartReservation.complaint_id == complaint_id).order_by(VSPartReservation.id.desc()).all()
    srcs = db.query(VSPartSourcingRequest).filter(VSPartSourcingRequest.complaint_id == complaint_id).order_by(VSPartSourcingRequest.id.desc()).all()
    disps = db.query(VSPartDispatch).filter(VSPartDispatch.complaint_id == complaint_id).order_by(VSPartDispatch.id.desc()).all()
    dt_rev = db.query(VSDowntimeSupportReview).filter(VSDowntimeSupportReview.complaint_id == complaint_id).first()
    rep = db.query(VSRepairExecution).filter(VSRepairExecution.complaint_id == complaint_id).first()
    pdir = db.query(VSPDIRCheck).filter(VSPDIRCheck.complaint_id == complaint_id).first()
    handover = db.query(VSDeliveryHandover).filter(VSDeliveryHandover.complaint_id == complaint_id).first()
    fprs = db.query(VSFailedPartReturn).filter(VSFailedPartReturn.complaint_id == complaint_id).order_by(VSFailedPartReturn.id.desc()).all()
    rcas = db.query(VSRCA8DAction).filter(VSRCA8DAction.complaint_id == complaint_id).order_by(VSRCA8DAction.id.desc()).all()
    cust_upds = db.query(VSCustomerUpdateLog).filter(VSCustomerUpdateLog.complaint_id == complaint_id).order_by(VSCustomerUpdateLog.created_at.desc()).all()
    audits = db.query(VSWorkflowAuditLog).filter(VSWorkflowAuditLog.complaint_id == complaint_id).order_by(VSWorkflowAuditLog.created_at.desc()).all()
    alerts = db.query(VSWorkflowSLAAlert).filter(VSWorkflowSLAAlert.complaint_id == complaint_id).order_by(VSWorkflowSLAAlert.triggered_at.desc()).all()

    return VSWorkflowCaseOut(
        complaint_id=complaint.id,
        complaint_no=complaint.complaint_no,
        job_card_status=complaint.status,
        breakdown_request=_fmt_br(br),
        fir=_fmt_fir(fir) if fir else None,
        diagnosis_runs=[_fmt_sop_run(r) for r in runs],
        oem_escalations=[_fmt_oem(e) for e in escs],
        warranty_assessment=_fmt_warranty(wa) if wa else None,
        estimates=[VSServiceEstimateOut.model_validate(e) for e in ests],
        technical_approvals=[_fmt_ho(h) for h in hos],
        part_reservations=[_fmt_res(r) for r in res],
        sourcing_requests=[_fmt_src(s) for s in srcs],
        part_dispatches=[VSPartDispatchOut.model_validate(d) for d in disps],
        downtime_review=_fmt_downtime(dt_rev) if dt_rev else None,
        repair_execution=_fmt_repair(rep) if rep else None,
        pdir_check=_fmt_pdir(pdir) if pdir else None,
        delivery_handover=VSDeliveryHandoverOut.model_validate(handover) if handover else None,
        failed_part_returns=[_fmt_fpr(f) for f in fprs],
        rca_8d_actions=[_fmt_rca(a) for a in rcas],
        customer_updates=[_fmt_cust_upd(u) for u in cust_upds],
        audit_logs=[VSWorkflowAuditLogOut.model_validate(a) for a in audits],
        sla_alerts=[VSWorkflowSLAAlertOut.model_validate(al) for al in alerts],
        downtime_hours=downtime_hours,
        is_over_48h=is_over_48h,
    )


@router.put("/cases/{complaint_id}/diagnosis", response_model=VSDiagnosticSOPRunOut)
def save_diagnosis_endpoint(
    complaint_id: int,
    payload: VSDiagnosticSOPRunSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = svc.save_diagnostic_sop_run(db, complaint_id, payload.model_dump(), current_user)
    db.commit()
    db.refresh(run)
    return _fmt_sop_run(run)


@router.post("/cases/{complaint_id}/diagnosis/decide")
def decide_diagnosis_endpoint(
    complaint_id: int,
    payload: VSDiagnosticSOPDecide,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run, esc = svc.decide_diagnostic_sop(db, complaint_id, payload.outcome, payload.model_dump(), current_user)
    db.commit()
    db.refresh(run)
    if esc:
        db.refresh(esc)
    return {
        "diagnosis": _fmt_sop_run(run),
        "oem_escalation": _fmt_oem(esc) if esc else None,
    }


@router.delete("/diagnosis/{run_id}")
def delete_sop_run_endpoint(
    run_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_sop_run(db, run_id)
    db.commit()
    return {"detail": "Diagnostic SOP run deleted"}


@router.get("/oem-escalations", response_model=List[VSOEMEscalationOut])
def list_oem_escalations_endpoint(
    status_filter: Optional[str] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(VSOEMEscalation).order_by(VSOEMEscalation.created_at.desc())
    if status_filter:
        q = q.filter(VSOEMEscalation.status == status_filter)
    return [_fmt_oem(e) for e in q.all()]


@router.put("/cases/{complaint_id}/oem-escalation", response_model=VSOEMEscalationOut)
def update_oem_escalation_endpoint(
    complaint_id: int,
    payload: VSOEMEscalationSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    esc = svc.update_oem_escalation(db, complaint_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(esc)
    return _fmt_oem(esc)


@router.delete("/oem-escalations/{escalation_id}")
def delete_oem_escalation_endpoint(
    escalation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_oem_escalation(db, escalation_id)
    db.commit()
    return {"detail": "OEM escalation deleted"}


@router.put("/cases/{complaint_id}/warranty", response_model=VSWarrantyAssessmentOut)
def save_warranty_endpoint(
    complaint_id: int,
    payload: VSWarrantySave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    wa = svc.save_warranty_decision(db, complaint_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(wa)
    return _fmt_warranty(wa)


@router.delete("/cases/{complaint_id}/warranty")
def delete_warranty_endpoint(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_warranty_assessment(db, complaint_id)
    db.commit()
    return {"detail": "Warranty assessment deleted"}


@router.put("/cases/{complaint_id}/estimate", response_model=VSServiceEstimateOut)
def upsert_estimate_endpoint(
    complaint_id: int,
    payload: VSEstimateSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    est = svc.upsert_service_estimate(db, complaint_id, payload.model_dump(), current_user)
    db.commit()
    db.refresh(est)
    return VSServiceEstimateOut.model_validate(est)


@router.post("/estimates/{estimate_id}/consent", response_model=VSServiceEstimateOut)
def record_estimate_consent_endpoint(
    estimate_id: int,
    payload: VSEstimateConsentSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    est = svc.record_estimate_consent(db, estimate_id, payload.model_dump(), current_user)
    db.commit()
    db.refresh(est)
    return VSServiceEstimateOut.model_validate(est)


@router.delete("/estimates/{estimate_id}")
def delete_estimate_endpoint(
    estimate_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_estimate(db, estimate_id)
    db.commit()
    return {"detail": "Service estimate deleted"}


@router.post("/cases/{complaint_id}/ho-approval", response_model=VSTechnicalApprovalOut, status_code=status.HTTP_201_CREATED)
def request_ho_approval_endpoint(
    complaint_id: int,
    payload: VSTechnicalApprovalCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rec = svc.request_technical_approval(db, complaint_id, payload.model_dump(), current_user)
    db.commit()
    db.refresh(rec)
    return _fmt_ho(rec)


@router.patch("/ho-approval/{approval_id}", response_model=VSTechnicalApprovalOut)
def update_ho_approval_endpoint(
    approval_id: int,
    payload: VSTechnicalApprovalUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rec = svc.update_technical_approval(db, approval_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(rec)
    return _fmt_ho(rec)


@router.post("/ho-approval/{approval_id}/decide", response_model=VSTechnicalApprovalOut)
def decide_ho_approval_endpoint(
    approval_id: int,
    payload: VSTechnicalApprovalDecide,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rec = svc.decide_technical_approval(db, approval_id, payload.model_dump(), current_user)
    db.commit()
    db.refresh(rec)
    return _fmt_ho(rec)


@router.delete("/ho-approval/{approval_id}")
def delete_ho_approval_endpoint(
    approval_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_technical_approval(db, approval_id)
    db.commit()
    return {"detail": "Technical approval deleted"}


@router.post("/cases/{complaint_id}/parts/check-and-reserve")
def check_and_reserve_parts_endpoint(
    complaint_id: int,
    payload: VSPartCheckReserveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    res, srcs = svc.check_and_reserve_parts(db, complaint_id, [i.model_dump() for i in payload.items], current_user)
    db.commit()
    for r in res:
        db.refresh(r)
    for s in srcs:
        db.refresh(s)
    return {
        "reservations": [_fmt_res(r) for r in res],
        "sourcing_requests": [_fmt_src(s) for s in srcs],
    }


@router.patch("/sourcing/{sourcing_id}", response_model=VSPartSourcingRequestOut)
def update_sourcing_endpoint(
    sourcing_id: int,
    payload: VSPartSourcingUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    src = svc.update_sourcing_request(db, sourcing_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(src)
    return _fmt_src(src)


@router.delete("/reservations/{reservation_id}")
def release_and_delete_reservation_endpoint(
    reservation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.release_and_delete_reservation(db, reservation_id)
    db.commit()
    return {"detail": "Part reservation released and deleted"}


@router.delete("/sourcing/{sourcing_id}")
def delete_sourcing_endpoint(
    sourcing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_sourcing_request(db, sourcing_id)
    db.commit()
    return {"detail": "Sourcing request deleted"}


@router.post("/cases/{complaint_id}/parts/dispatch", response_model=VSPartDispatchOut, status_code=status.HTTP_201_CREATED)
def create_dispatch_endpoint(
    complaint_id: int,
    payload: VSPartDispatchSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    disp = svc.create_or_update_dispatch(db, complaint_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(disp)
    return disp


@router.patch("/cases/{complaint_id}/parts/dispatch/{dispatch_id}", response_model=VSPartDispatchOut)
def update_dispatch_endpoint(
    complaint_id: int,
    dispatch_id: int,
    payload: VSPartDispatchSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    disp = svc.create_or_update_dispatch(
        db, complaint_id, payload.model_dump(exclude_unset=True), current_user, dispatch_id=dispatch_id
    )
    db.commit()
    db.refresh(disp)
    return disp


@router.delete("/cases/{complaint_id}/parts/dispatch/{dispatch_id}")
def delete_dispatch_endpoint(
    complaint_id: int,
    dispatch_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_part_dispatch(db, complaint_id, dispatch_id)
    db.commit()
    return {"detail": "Part dispatch deleted"}


@router.put("/cases/{complaint_id}/downtime-support", response_model=VSDowntimeSupportReviewOut)
def upsert_downtime_support_endpoint(
    complaint_id: int,
    payload: VSDowntimeSupportSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rev = svc.upsert_downtime_support(db, complaint_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(rev)
    return _fmt_downtime(rev)


@router.post("/cases/{complaint_id}/downtime-support/loaner-approve", response_model=VSDowntimeSupportReviewOut)
def approve_loaner_jointly_endpoint(
    complaint_id: int,
    payload: VSLoanerJointApprovalIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rev = svc.approve_loaner_jointly(db, complaint_id, payload.slot, payload.decision, payload.notes, current_user)
    db.commit()
    db.refresh(rev)
    return _fmt_downtime(rev)


@router.delete("/cases/{complaint_id}/downtime-support")
def delete_downtime_support_endpoint(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_downtime_support(db, complaint_id)
    db.commit()
    return {"detail": "Downtime support review deleted"}


@router.put("/cases/{complaint_id}/repair", response_model=VSRepairExecutionOut)
def upsert_repair_endpoint(
    complaint_id: int,
    payload: VSRepairExecutionSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rep = svc.upsert_repair_execution(db, complaint_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(rep)
    return _fmt_repair(rep)


@router.delete("/cases/{complaint_id}/repair")
def delete_repair_endpoint(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_repair_execution(db, complaint_id)
    db.commit()
    return {"detail": "Repair execution deleted"}


@router.put("/cases/{complaint_id}/pdir", response_model=VSPDIRCheckOut)
def upsert_pdir_endpoint(
    complaint_id: int,
    payload: VSPDIRCheckSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    pdir = svc.upsert_pdir_check(db, complaint_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(pdir)
    return _fmt_pdir(pdir)


@router.delete("/cases/{complaint_id}/pdir")
def delete_pdir_endpoint(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_pdir_check(db, complaint_id)
    db.commit()
    return {"detail": "PDIR check deleted"}


@router.post("/cases/{complaint_id}/deliver-and-close")
def deliver_and_close_endpoint(
    complaint_id: int,
    payload: VSDeliveryHandoverSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    handover, br = svc.deliver_and_close_job_card(db, complaint_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(handover)
    db.refresh(br)
    return {
        "delivery_handover": VSDeliveryHandoverOut.model_validate(handover),
        "breakdown_request": _fmt_br(br),
    }


@router.patch("/cases/{complaint_id}/delivery-handover", response_model=VSDeliveryHandoverOut)
def update_delivery_handover_endpoint(
    complaint_id: int,
    payload: VSDeliveryHandoverSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    handover = svc.update_delivery_handover(db, complaint_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(handover)
    return VSDeliveryHandoverOut.model_validate(handover)


@router.delete("/cases/{complaint_id}/delivery-handover")
def delete_delivery_handover_endpoint(
    complaint_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_delivery_handover(db, complaint_id)
    db.commit()
    return {"detail": "Delivery handover deleted"}


# ---------------------------------------------------------------------------
# Stage 14 & 15: Independent Failed-Part Return, OEM Inspection & RCA/8D
# ---------------------------------------------------------------------------
@router.get("/failed-part-returns", response_model=List[VSFailedPartReturnOut])
def list_failed_part_returns(
    status_filter: Optional[str] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(VSFailedPartReturn).order_by(VSFailedPartReturn.created_at.desc())
    if status_filter:
        q = q.filter(VSFailedPartReturn.status == status_filter)
    return [_fmt_fpr(f) for f in q.all()]


@router.post("/cases/{complaint_id}/failed-part-returns", response_model=VSFailedPartReturnOut, status_code=status.HTTP_201_CREATED)
def create_failed_part_return_endpoint(
    complaint_id: int,
    payload: VSFailedPartReturnCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fpr = svc.create_failed_part_return(db, complaint_id, payload.model_dump(), current_user)
    db.commit()
    db.refresh(fpr)
    return _fmt_fpr(fpr)


@router.get("/failed-part-returns/{return_id}", response_model=VSFailedPartReturnOut)
def get_failed_part_return_endpoint(
    return_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fpr = db.get(VSFailedPartReturn, return_id)
    if not fpr:
        raise HTTPException(status_code=404, detail="Failed part return not found")
    return _fmt_fpr(fpr)


@router.patch("/failed-part-returns/{return_id}", response_model=VSFailedPartReturnOut)
def update_failed_part_return_endpoint(
    return_id: int,
    payload: VSFailedPartReturnUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fpr = svc.update_failed_part_return(db, return_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(fpr)
    return _fmt_fpr(fpr)


@router.delete("/failed-part-returns/{return_id}")
def delete_failed_part_return_endpoint(
    return_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_failed_part_return(db, return_id)
    db.commit()
    return {"detail": "Failed part return deleted"}


@router.put("/failed-part-returns/{return_id}/inspection", response_model=VSOEMInspectionOut)
def upsert_oem_inspection_endpoint(
    return_id: int,
    payload: VSOEMInspectionSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    insp = svc.upsert_oem_inspection(db, return_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(insp)
    return VSOEMInspectionOut.model_validate(insp)


@router.get("/rca-8d", response_model=List[VSRCA8DActionOut])
def list_rca_8d_actions(
    status_filter: Optional[str] = Query(None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(VSRCA8DAction).order_by(VSRCA8DAction.created_at.desc())
    if status_filter:
        q = q.filter(VSRCA8DAction.status == status_filter)
    return [_fmt_rca(a) for a in q.all()]


@router.post("/cases/{complaint_id}/rca-8d", response_model=VSRCA8DActionOut, status_code=status.HTTP_201_CREATED)
def create_rca_8d_endpoint(
    complaint_id: int,
    payload: VSRCA8DCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    act = svc.create_rca_8d_action(db, complaint_id, payload.model_dump(), current_user)
    db.commit()
    db.refresh(act)
    return _fmt_rca(act)


@router.get("/rca-8d/{action_id}", response_model=VSRCA8DActionOut)
def get_rca_8d_endpoint(
    action_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    act = db.get(VSRCA8DAction, action_id)
    if not act:
        raise HTTPException(status_code=404, detail="RCA/8D action not found")
    return _fmt_rca(act)


@router.patch("/rca-8d/{action_id}", response_model=VSRCA8DActionOut)
def update_rca_8d_endpoint(
    action_id: int,
    payload: VSRCA8DUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    act = svc.update_rca_8d_action(db, action_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(act)
    return _fmt_rca(act)


@router.delete("/rca-8d/{action_id}")
def delete_rca_8d_endpoint(
    action_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    svc.delete_rca_8d_action(db, action_id)
    db.commit()
    return {"detail": "RCA/8D action deleted"}


@router.put("/rca-8d/{action_id}/supplier-npd", response_model=VSSupplierNPDReviewOut)
def upsert_supplier_npd_endpoint(
    action_id: int,
    payload: VSSupplierNPDReviewSave,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rev = svc.upsert_supplier_npd_review(db, action_id, payload.model_dump(exclude_unset=True), current_user)
    db.commit()
    db.refresh(rev)
    return _fmt_npd(rev)


# ---------------------------------------------------------------------------
# Stage 16: Customer Updates, SLA Evaluation & Service Control Tower
# ---------------------------------------------------------------------------
@router.post("/cases/{complaint_id}/customer-updates", response_model=VSCustomerUpdateOut, status_code=status.HTTP_201_CREATED)
def log_customer_update_endpoint(
    complaint_id: int,
    payload: VSCustomerUpdateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    complaint = db.get(VSComplaint, complaint_id)
    if not complaint:
        raise HTTPException(status_code=404, detail="Job Card not found")
    br = svc.ensure_workflow_for_complaint(db, complaint, current_user)
    upd = VSCustomerUpdateLog(
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        channel=payload.channel,
        update_text=payload.update_text.strip(),
        next_update_due_at=svc.ensure_aware(payload.next_update_due_at),
        logged_by_id=current_user.id,
    )
    db.add(upd)
    dt_rev = db.query(VSDowntimeSupportReview).filter(VSDowntimeSupportReview.complaint_id == complaint_id).first()
    if dt_rev and payload.next_update_due_at:
        dt_rev.next_customer_update_due_at = svc.ensure_aware(payload.next_update_due_at)
    db.flush()
    svc.log_audit(
        db,
        complaint_id=complaint_id,
        breakdown_request_id=br.id,
        entity_type="VSCustomerUpdateLog",
        entity_id=upd.id,
        action="CUSTOMER_UPDATE_LOGGED",
        actor=current_user,
        notes=upd.update_text,
    )
    db.commit()
    db.refresh(upd)
    return _fmt_cust_upd(upd)


@router.post("/sla/evaluate", response_model=List[VSWorkflowSLAAlertOut])
def evaluate_slas_now(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    alerts = vs_sla_monitor.evaluate_vs_slas(db)
    db.commit()
    return [VSWorkflowSLAAlertOut.model_validate(a) for a in alerts]


@router.post("/sla/alerts/{alert_id}/acknowledge", response_model=VSWorkflowSLAAlertOut)
def acknowledge_sla_alert(
    alert_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    al = db.get(VSWorkflowSLAAlert, alert_id)
    if not al:
        raise HTTPException(status_code=404, detail="SLA alert not found")
    al.acknowledged_by_id = current_user.id
    al.acknowledged_at = svc.now_utc()
    db.commit()
    db.refresh(al)
    return VSWorkflowSLAAlertOut.model_validate(al)


@router.get("/control-tower", response_model=VSControlTowerOut)
def get_control_tower_endpoint(
    search: Optional[str] = Query(None),
    stage: Optional[str] = Query(None),
    filter_flag: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return svc.query_control_tower(db, search=search, stage=stage, filter_flag=filter_flag)


# ---------------------------------------------------------------------------
# Public Token Endpoints (Estimate Consent & Delivery Acknowledgment)
# ---------------------------------------------------------------------------
@router.get("/public/estimate/{token}", response_model=VSServiceEstimateOut)
def get_public_estimate(token: str, db: Session = Depends(get_db)):
    est = db.query(VSServiceEstimate).filter(VSServiceEstimate.consent_token == token).first()
    if not est:
        raise HTTPException(status_code=404, detail="Estimate link is invalid")
    return VSServiceEstimateOut.model_validate(est)


@router.post("/public/estimate/{token}/consent", response_model=VSServiceEstimateOut)
def submit_public_estimate_consent(
    token: str,
    payload: VSEstimateConsentSave,
    db: Session = Depends(get_db),
):
    est = db.query(VSServiceEstimate).filter(VSServiceEstimate.consent_token == token).first()
    if not est:
        raise HTTPException(status_code=404, detail="Estimate link is invalid")
    updated = svc.record_estimate_consent(
        db, est.id, payload.model_dump(), actor=None, actor_name_override="Customer (Public Link)"
    )
    db.commit()
    db.refresh(updated)
    return VSServiceEstimateOut.model_validate(updated)


@router.get("/public/delivery/{token}", response_model=VSDeliveryHandoverOut)
def get_public_delivery(token: str, db: Session = Depends(get_db)):
    handover = db.query(VSDeliveryHandover).filter(VSDeliveryHandover.ack_token == token).first()
    if not handover:
        raise HTTPException(status_code=404, detail="Delivery acknowledgment link is invalid")
    return VSDeliveryHandoverOut.model_validate(handover)


@router.post("/public/delivery/{token}/acknowledge", response_model=VSDeliveryHandoverOut)
def submit_public_delivery_ack(
    token: str,
    payload: dict[str, Any],
    db: Session = Depends(get_db),
):
    handover = db.query(VSDeliveryHandover).filter(VSDeliveryHandover.ack_token == token).first()
    if not handover:
        raise HTTPException(status_code=404, detail="Delivery acknowledgment link is invalid")
    handover.customer_comments = payload.get("customer_comments", handover.customer_comments)
    handover.customer_signature_data = payload.get("customer_signature_data", handover.customer_signature_data)
    handover.customer_acknowledged = True
    handover.customer_acknowledged_at = svc.now_utc()
    db.commit()
    db.refresh(handover)
    return VSDeliveryHandoverOut.model_validate(handover)
