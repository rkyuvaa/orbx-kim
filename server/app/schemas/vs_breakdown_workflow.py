from datetime import date, datetime
import re
from typing import Any, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


def _require_non_blank(val: Any, field_label: str) -> str:
    if not isinstance(val, str) or not val.strip():
        raise ValueError(f"{field_label} is required and cannot be blank")
    return val.strip()


def _optional_non_blank(val: Any, field_label: str) -> Optional[str]:
    if val is None:
        return None
    if not isinstance(val, str):
        raise ValueError(f"{field_label} must be text")
    stripped = val.strip()
    if not stripped:
        raise ValueError(f"{field_label} cannot be blank")
    return stripped


def _validate_attachment_url(val: Any) -> str:
    if not isinstance(val, str) or not val.strip():
        raise ValueError("Attachment URL cannot be blank")
    s = val.strip()
    if not (s.startswith("/uploads/") or s.startswith("http://") or s.startswith("https://")):
        raise ValueError(f"Invalid attachment reference '{s}'; must be an uploaded path or http(s) URL")
    return s


def _validate_attachment_list(vals: Any) -> List[str]:
    if vals is None:
        return []
    return [_validate_attachment_url(v) for v in vals]


def _empty_to_none(val: Any) -> Any:
    if isinstance(val, str) and not val.strip():
        return None
    return val


# ---------------------------------------------------------------------------
# Stage 1: Breakdown Request
# ---------------------------------------------------------------------------
class VSBreakdownRequestCreate(BaseModel):
    report_channel: Literal["DEALER", "RSA", "CALL_CENTER", "QR"] = "CALL_CENTER"
    priority: Literal["P1", "P2", "OTHER"] = "P1"
    customer_application_id: Optional[int] = None
    service_center_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    kit_id: Optional[int] = None
    assigned_advisor_id: Optional[int] = None

    customer_name: str = Field(..., min_length=1, max_length=120)
    customer_phone: str = Field(..., min_length=5, max_length=20)
    reported_by_name: str = Field(..., min_length=1, max_length=120)
    reported_by_phone: str = Field(..., min_length=5, max_length=20)

    vin_chassis_no: Optional[str] = Field(None, max_length=80)
    vehicle_reg_no: Optional[str] = Field(None, max_length=40)
    retrofit_kit_no: Optional[str] = Field(None, max_length=80)
    battery_serial_no: Optional[str] = Field(None, max_length=100)
    motor_serial_no: Optional[str] = Field(None, max_length=100)

    breakdown_at: Optional[datetime] = None
    breakdown_location: str = Field(..., min_length=1, max_length=500)
    gps_latitude: Optional[float] = Field(None, ge=-90, le=90)
    gps_longitude: Optional[float] = Field(None, ge=-180, le=180)
    odometer_km: Optional[float] = Field(None, ge=0)
    battery_soc_pct: Optional[float] = Field(None, ge=0, le=100)
    voc_description: str = Field(..., min_length=1)
    evidence_urls: List[str] = Field(default_factory=list)

    @field_validator("customer_name", "reported_by_name", "breakdown_location", "voc_description")
    @classmethod
    def _v_req_text(cls, v: str, info) -> str:
        return _require_non_blank(v, info.field_name)

    @field_validator("customer_phone", "reported_by_phone")
    @classmethod
    def _v_phone(cls, v: str, info) -> str:
        s = _require_non_blank(v, info.field_name)
        digits = re.sub(r"\D", "", s)
        if len(digits) < 5:
            raise ValueError(f"{info.field_name} must contain at least 5 digits")
        return s

    @field_validator("evidence_urls")
    @classmethod
    def _v_evidence(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSBreakdownRequestUpdate(BaseModel):
    report_channel: Optional[Literal["DEALER", "RSA", "CALL_CENTER", "QR"]] = None
    priority: Optional[Literal["P1", "P2", "OTHER"]] = None
    customer_application_id: Optional[int] = None
    service_center_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    kit_id: Optional[int] = None
    assigned_advisor_id: Optional[int] = None

    customer_name: Optional[str] = Field(None, max_length=120)
    customer_phone: Optional[str] = Field(None, max_length=20)
    reported_by_name: Optional[str] = Field(None, max_length=120)
    reported_by_phone: Optional[str] = Field(None, max_length=20)

    vin_chassis_no: Optional[str] = Field(None, max_length=80)
    vehicle_reg_no: Optional[str] = Field(None, max_length=40)
    retrofit_kit_no: Optional[str] = Field(None, max_length=80)
    battery_serial_no: Optional[str] = Field(None, max_length=100)
    motor_serial_no: Optional[str] = Field(None, max_length=100)

    breakdown_at: Optional[datetime] = None
    breakdown_location: Optional[str] = Field(None, max_length=500)
    gps_latitude: Optional[float] = Field(None, ge=-90, le=90)
    gps_longitude: Optional[float] = Field(None, ge=-180, le=180)
    odometer_km: Optional[float] = Field(None, ge=0)
    battery_soc_pct: Optional[float] = Field(None, ge=0, le=100)
    voc_description: Optional[str] = None
    evidence_urls: Optional[List[str]] = None

    @field_validator("customer_name", "reported_by_name", "breakdown_location", "voc_description")
    @classmethod
    def _v_opt_text(cls, v: Optional[str], info) -> Optional[str]:
        return _optional_non_blank(v, info.field_name)

    @field_validator("customer_phone", "reported_by_phone")
    @classmethod
    def _v_opt_phone(cls, v: Optional[str], info) -> Optional[str]:
        if v is None:
            return None
        s = _require_non_blank(v, info.field_name)
        digits = re.sub(r"\D", "", s)
        if len(digits) < 5:
            raise ValueError(f"{info.field_name} must contain at least 5 digits")
        return s

    @field_validator("evidence_urls")
    @classmethod
    def _v_opt_evidence(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        return _validate_attachment_list(v)


class VSBreakdownRequestOut(ORMModel):
    id: int
    request_no: str
    report_channel: str
    priority: str
    customer_application_id: Optional[int] = None
    service_center_id: Optional[int] = None
    service_center_name: Optional[str] = None
    vehicle_id: Optional[int] = None
    kit_id: Optional[int] = None
    complaint_id: Optional[int] = None
    complaint_no: Optional[str] = None
    assigned_advisor_id: Optional[int] = None
    assigned_advisor_name: Optional[str] = None
    current_owner_id: Optional[int] = None
    current_owner_name: Optional[str] = None
    customer_name: str
    customer_phone: str
    reported_by_name: str
    reported_by_phone: str
    vin_chassis_no: Optional[str] = None
    vehicle_reg_no: Optional[str] = None
    retrofit_kit_no: Optional[str] = None
    battery_serial_no: Optional[str] = None
    motor_serial_no: Optional[str] = None
    breakdown_at: datetime
    breakdown_location: str
    gps_latitude: Optional[float] = None
    gps_longitude: Optional[float] = None
    odometer_km: Optional[float] = None
    battery_soc_pct: Optional[float] = None
    voc_description: str
    evidence_urls: List[str] = []
    response_timer_started_at: datetime
    downtime_started_at: datetime
    workflow_stage: str
    next_action: Optional[str] = None
    next_action_due_at: Optional[datetime] = None
    sla_paused: bool
    is_closed: bool
    closed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 2: FIR & Job Card
# ---------------------------------------------------------------------------
class VSJobCardFIRCreate(BaseModel):
    technician_id: Optional[int] = None
    service_mode: Literal["CENTER", "OFFSITE"] = "CENTER"
    initial_observations: str = Field(..., min_length=1)
    odometer_km: Optional[float] = Field(None, ge=0)
    battery_soc_pct: Optional[float] = Field(None, ge=0, le=100)
    fault_codes: List[str] = Field(default_factory=list)
    evidence_urls: List[str] = Field(default_factory=list)
    source: Optional[str] = None
    category: Optional[str] = None
    completed_at: Optional[datetime] = None
    mark_completed: bool = True

    @field_validator("initial_observations")
    @classmethod
    def _v_obs(cls, v: str, info) -> str:
        return _require_non_blank(v, info.field_name)

    @field_validator("evidence_urls")
    @classmethod
    def _v_ev(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSJobCardFIROut(ORMModel):
    id: int
    complaint_id: int
    breakdown_request_id: int
    technician_id: Optional[int] = None
    technician_name: Optional[str] = None
    service_mode: str
    initial_observations: str
    odometer_km: Optional[float] = None
    battery_soc_pct: Optional[float] = None
    fault_codes: List[str] = []
    evidence_urls: List[str] = []
    target_due_at: datetime
    completed_at: Optional[datetime] = None
    sla_status: str
    created_at: datetime
    updated_at: datetime


class VSCreateJobCardResponse(BaseModel):
    breakdown_request: VSBreakdownRequestOut
    complaint_id: int
    complaint_no: str
    fir: VSJobCardFIROut


# ---------------------------------------------------------------------------
# Stage 3: Diagnostic SOP
# ---------------------------------------------------------------------------
class VSSOPChecklistItem(BaseModel):
    key: str = Field(..., min_length=1, max_length=60)
    label: str = Field(..., min_length=1, max_length=255)
    required: bool = True
    evidence_required: bool = False


class VSDiagnosticSOPTemplateCreate(BaseModel):
    code: str = Field(..., min_length=1, max_length=60)
    name: str = Field(..., min_length=1, max_length=160)
    priority_scope: Literal["P1", "P2", "ALL"] = "ALL"
    version: str = Field("1.0", min_length=1, max_length=30)
    checklist_schema: List[VSSOPChecklistItem] = Field(default_factory=list)
    is_active: bool = True

    @field_validator("code", "name", "version")
    @classmethod
    def _v_tpl_text(cls, v: str, info) -> str:
        return _require_non_blank(v, info.field_name)


class VSDiagnosticSOPTemplateUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=160)
    priority_scope: Optional[Literal["P1", "P2", "ALL"]] = None
    checklist_schema: Optional[List[VSSOPChecklistItem]] = None
    is_active: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def _v_tpl_name(cls, v: Optional[str], info) -> Optional[str]:
        return _optional_non_blank(v, info.field_name)


class VSDiagnosticSOPTemplateOut(ORMModel):
    id: int
    code: str
    name: str
    priority_scope: str
    version: str
    checklist_schema: List[dict[str, Any]] = []
    is_active: bool
    created_at: datetime
    updated_at: datetime


class VSDiagnosticSOPRunSave(BaseModel):
    template_id: Optional[int] = None
    sop_code: Optional[str] = Field(None, max_length=60)
    sop_version: Optional[str] = Field(None, max_length=30)
    technician_id: Optional[int] = None
    checklist_answers: dict[str, Any] = Field(default_factory=dict)
    test_results: Optional[str] = None
    observations: Optional[str] = None
    evidence_urls: List[str] = Field(default_factory=list)
    create_new: bool = False

    @field_validator("evidence_urls")
    @classmethod
    def _v_ev(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSDiagnosticSOPDecide(BaseModel):
    outcome: Literal["RESOLVED", "UNRESOLVED"]
    oem_owner_id: Optional[int] = None
    oem_contact_name: Optional[str] = Field(None, max_length=120)
    oem_contact_email: Optional[EmailStr] = None
    preliminary_cause: Optional[str] = None
    investigation_evidence: List[str] = Field(default_factory=list)

    @field_validator("oem_contact_email", mode="before")
    @classmethod
    def _v_email(cls, v: Any) -> Any:
        return _empty_to_none(v)

    @field_validator("investigation_evidence")
    @classmethod
    def _v_ev(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSDiagnosticSOPRunOut(ORMModel):
    id: int
    complaint_id: int
    template_id: Optional[int] = None
    sop_code: str
    sop_version: str
    technician_id: Optional[int] = None
    technician_name: Optional[str] = None
    checklist_answers: dict[str, Any] = {}
    test_results: Optional[str] = None
    observations: Optional[str] = None
    evidence_urls: List[str] = []
    target_due_at: datetime
    completed_at: Optional[datetime] = None
    outcome: str
    is_complete: bool
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 4: OEM Escalation
# ---------------------------------------------------------------------------
class VSOEMEscalationSave(BaseModel):
    oem_owner_id: Optional[int] = None
    oem_contact_name: Optional[str] = Field(None, max_length=120)
    oem_contact_email: Optional[EmailStr] = None
    investigation_evidence: Optional[List[str]] = None
    preliminary_cause: Optional[str] = None
    initial_rca_summary: Optional[str] = None
    next_decision_note: Optional[str] = Field(None, max_length=255)
    status: Optional[Literal["OPEN", "IN_REVIEW", "RCA_RECEIVED", "CLOSED"]] = None

    @field_validator("oem_contact_email", mode="before")
    @classmethod
    def _v_email(cls, v: Any) -> Any:
        return _empty_to_none(v)

    @field_validator("investigation_evidence")
    @classmethod
    def _v_ev(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return None
        return _validate_attachment_list(v)


class VSOEMEscalationOut(ORMModel):
    id: int
    escalation_no: str
    complaint_id: int
    breakdown_request_id: int
    vehicle_id: Optional[int] = None
    diagnosis_run_id: Optional[int] = None
    oem_owner_id: Optional[int] = None
    oem_owner_name: Optional[str] = None
    oem_contact_name: Optional[str] = None
    oem_contact_email: Optional[str] = None
    investigation_evidence: List[str] = []
    preliminary_cause: Optional[str] = None
    initial_rca_summary: Optional[str] = None
    escalated_at: datetime
    due_at: datetime
    same_day_due_date: Optional[date] = None
    rca_submitted_at: Optional[datetime] = None
    next_decision_note: Optional[str] = None
    status: str
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 5: Warranty Decision
# ---------------------------------------------------------------------------
class VSWarrantySave(BaseModel):
    affected_component_id: Optional[int] = None
    bom_reference: Optional[str] = Field(None, max_length=120)
    checklist_answers: dict[str, Any] = Field(default_factory=dict)
    decision: Literal["ELIGIBLE", "NOT_ELIGIBLE", "PENDING"]
    decision_reason: Optional[str] = None
    approver_id: Optional[int] = None
    pending_owner_id: Optional[int] = None
    pending_due_at: Optional[datetime] = None
    supporting_docs: List[str] = Field(default_factory=list)
    oem_warranty_auth_status: Optional[Literal["NOT_REQUIRED", "REQUESTED", "APPROVED", "REJECTED"]] = None
    oem_warranty_auth_ref: Optional[str] = Field(None, max_length=100)

    @field_validator("supporting_docs")
    @classmethod
    def _v_docs(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSWarrantyAssessmentOut(ORMModel):
    id: int
    complaint_id: int
    vehicle_id: Optional[int] = None
    affected_component_id: Optional[int] = None
    kit_id: Optional[int] = None
    bom_reference: Optional[str] = None
    checklist_answers: dict[str, Any] = {}
    decision: str
    decision_reason: Optional[str] = None
    approver_id: Optional[int] = None
    approver_name: Optional[str] = None
    decided_at: Optional[datetime] = None
    pending_owner_id: Optional[int] = None
    pending_owner_name: Optional[str] = None
    pending_due_at: Optional[datetime] = None
    supporting_docs: List[str] = []
    oem_warranty_auth_requested_at: Optional[datetime] = None
    oem_warranty_auth_status: str
    oem_warranty_auth_ref: Optional[str] = None
    target_due_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 6: Estimate & Customer Consent
# ---------------------------------------------------------------------------
class VSEstimateLineIn(BaseModel):
    line_type: Literal["PART", "LABOR"] = "PART"
    inv_item_id: Optional[int] = None
    description: str = Field(..., min_length=1, max_length=255)
    qty: float = Field(1.0, gt=0)
    unit_price: float = Field(0.0, ge=0)
    tax_pct: float = Field(0.0, ge=0, le=100)

    @field_validator("description")
    @classmethod
    def _v_desc(cls, v: str, info) -> str:
        return _require_non_blank(v, info.field_name)


class VSEstimateSave(BaseModel):
    lines: List[VSEstimateLineIn] = Field(..., min_length=1)
    send_to_customer: bool = False
    create_new: bool = False


class VSEstimateConsentSave(BaseModel):
    consent_status: Literal["APPROVED", "REJECTED"]
    customer_decision_at: Optional[datetime] = None
    consent_evidence_url: Optional[str] = Field(None, max_length=500)
    consent_remarks: Optional[str] = None

    @field_validator("consent_evidence_url", mode="before")
    @classmethod
    def _v_url(cls, v: Any) -> Any:
        v = _empty_to_none(v)
        return _validate_attachment_url(v) if v is not None else None


class VSEstimateLineOut(ORMModel):
    id: int
    estimate_id: int
    line_type: str
    inv_item_id: Optional[int] = None
    description: str
    qty: float
    unit_price: float
    tax_pct: float
    line_total: float


class VSServiceEstimateOut(ORMModel):
    id: int
    estimate_no: str
    complaint_id: int
    subtotal_parts: float
    subtotal_labor: float
    tax_amount: float
    total_amount: float
    consent_status: str
    sent_at: Optional[datetime] = None
    customer_decision_at: Optional[datetime] = None
    consent_evidence_url: Optional[str] = None
    consent_remarks: Optional[str] = None
    consent_token: Optional[str] = None
    lines: List[VSEstimateLineOut] = []
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 7: Head Office Technical Approval
# ---------------------------------------------------------------------------
class VSTechnicalApprovalCreate(BaseModel):
    change_category: Literal["CHILD_PART", "SOFTWARE_UPDATE", "ASSEMBLY_REPLACEMENT"]
    proposed_repair: str = Field(..., min_length=1)
    technical_reason: str = Field(..., min_length=1)
    supporting_rca_evidence: List[str] = Field(default_factory=list)
    approver_id: Optional[int] = None

    @field_validator("proposed_repair", "technical_reason")
    @classmethod
    def _v_req(cls, v: str, info) -> str:
        return _require_non_blank(v, info.field_name)

    @field_validator("supporting_rca_evidence")
    @classmethod
    def _v_ev(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSTechnicalApprovalUpdate(BaseModel):
    change_category: Optional[Literal["CHILD_PART", "SOFTWARE_UPDATE", "ASSEMBLY_REPLACEMENT"]] = None
    proposed_repair: Optional[str] = None
    technical_reason: Optional[str] = None
    supporting_rca_evidence: Optional[List[str]] = None
    approver_id: Optional[int] = None

    @field_validator("proposed_repair", "technical_reason")
    @classmethod
    def _v_opt(cls, v: Optional[str], info) -> Optional[str]:
        return _optional_non_blank(v, info.field_name)

    @field_validator("supporting_rca_evidence")
    @classmethod
    def _v_ev(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        return _validate_attachment_list(v) if v is not None else None


class VSTechnicalApprovalDecide(BaseModel):
    decision: Literal["APPROVED", "REJECTED"]
    comments: Optional[str] = None


class VSTechnicalApprovalOut(ORMModel):
    id: int
    approval_no: str
    complaint_id: int
    change_category: str
    proposed_repair: str
    technical_reason: str
    supporting_rca_evidence: List[str] = []
    requested_by_id: Optional[int] = None
    requested_by_name: Optional[str] = None
    approver_id: Optional[int] = None
    approver_name: Optional[str] = None
    decision: str
    comments: Optional[str] = None
    target_due_at: datetime
    decided_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 8 & 9: Spare Parts Reservation, Sourcing & Dispatch
# ---------------------------------------------------------------------------
class VSPartReserveItemIn(BaseModel):
    inv_item_id: int
    store_id: Optional[int] = None
    qty_required: float = Field(..., gt=0)
    compatibility_verified: bool = True
    sourcing_type: Literal["PURCHASE", "PRODUCTION", "TRANSFER"] = "PURCHASE"
    sourcing_owner_id: Optional[int] = None
    expected_available_date: Optional[date] = None
    create_inv_pr: bool = False
    notes: Optional[str] = None


class VSPartCheckReserveRequest(BaseModel):
    items: List[VSPartReserveItemIn] = Field(..., min_length=1)


class VSPartReservationOut(ORMModel):
    id: int
    complaint_id: int
    vehicle_id: Optional[int] = None
    vin_chassis_no: Optional[str] = None
    inv_item_id: int
    item_sku: Optional[str] = None
    item_name: Optional[str] = None
    store_id: Optional[int] = None
    store_name: Optional[str] = None
    location_id: Optional[int] = None
    bin_id: Optional[int] = None
    qty_required: float
    qty_reserved: float
    compatibility_verified: bool
    inv_issue_id: Optional[int] = None
    status: str
    created_at: datetime
    updated_at: datetime


class VSPartSourcingUpdate(BaseModel):
    sourcing_type: Optional[Literal["PURCHASE", "PRODUCTION", "TRANSFER"]] = None
    owner_id: Optional[int] = None
    expected_available_date: Optional[date] = None
    status: Optional[Literal["OPEN", "IN_PROGRESS", "AVAILABLE", "CANCELLED"]] = None
    notes: Optional[str] = None
    notify_customer_eta: bool = False
    customer_eta_message: Optional[str] = None


class VSPartSourcingRequestOut(ORMModel):
    id: int
    sourcing_no: str
    complaint_id: int
    reservation_id: Optional[int] = None
    inv_item_id: int
    item_sku: Optional[str] = None
    item_name: Optional[str] = None
    qty: float
    sourcing_type: str
    inv_purchase_request_id: Optional[int] = None
    owner_id: Optional[int] = None
    owner_name: Optional[str] = None
    expected_available_date: Optional[date] = None
    customer_updated_at: Optional[datetime] = None
    status: str
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class VSPartDispatchSave(BaseModel):
    sourcing_request_id: Optional[int] = None
    source_type: Literal["PRODUCTION", "SOURCING", "STORES"] = "STORES"
    carrier_name: Optional[str] = Field(None, max_length=120)
    tracking_no: Optional[str] = Field(None, max_length=120)
    part_available_at: Optional[datetime] = None
    dispatched_at: Optional[datetime] = None
    expected_delivery_at: Optional[datetime] = None
    received_at: Optional[datetime] = None
    qty_dispatched: Optional[float] = Field(None, gt=0)
    qty_received: Optional[float] = Field(None, ge=0)
    revised_completion_eta: Optional[datetime] = None
    status: Optional[Literal["PENDING", "DISPATCHED", "DELAYED", "RECEIVED"]] = None


class VSPartDispatchOut(ORMModel):
    id: int
    dispatch_no: str
    complaint_id: int
    sourcing_request_id: Optional[int] = None
    source_type: str
    carrier_name: Optional[str] = None
    tracking_no: Optional[str] = None
    part_available_at: datetime
    target_min_at: datetime
    target_max_at: datetime
    dispatched_at: Optional[datetime] = None
    expected_delivery_at: Optional[datetime] = None
    received_at: Optional[datetime] = None
    qty_dispatched: float
    qty_received: float
    revised_completion_eta: Optional[datetime] = None
    status: str
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 10: >48h Downtime Support Review
# ---------------------------------------------------------------------------
class VSDowntimeSupportSave(BaseModel):
    standby_vehicle_assessed: Optional[bool] = None
    charger_support_assessed: Optional[bool] = None
    goodwill_assessed: Optional[bool] = None
    support_details: Optional[str] = None
    loaner_requested: Optional[bool] = None
    next_customer_update_due_at: Optional[datetime] = None
    status: Optional[Literal["OPEN", "ACTIVE", "CLOSED"]] = None


class VSLoanerJointApprovalIn(BaseModel):
    slot: Literal[1, 2]
    decision: Literal["APPROVED", "REJECTED"]
    notes: Optional[str] = None


class VSDowntimeSupportReviewOut(ORMModel):
    id: int
    complaint_id: int
    triggered_at: datetime
    standby_vehicle_assessed: bool
    charger_support_assessed: bool
    goodwill_assessed: bool
    support_details: Optional[str] = None
    loaner_requested: bool
    loaner_status: str
    loaner_approver_1_id: Optional[int] = None
    loaner_approver_1_name: Optional[str] = None
    loaner_approved_1_at: Optional[datetime] = None
    loaner_approver_1_notes: Optional[str] = None
    loaner_approver_2_id: Optional[int] = None
    loaner_approver_2_name: Optional[str] = None
    loaner_approved_2_at: Optional[datetime] = None
    loaner_approver_2_notes: Optional[str] = None
    next_customer_update_due_at: Optional[datetime] = None
    status: str
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 11: Repair Execution
# ---------------------------------------------------------------------------
class VSRepairExecutionSave(BaseModel):
    technical_approval_id: Optional[int] = None
    technician_id: Optional[int] = None
    repair_type: str = Field(..., min_length=1, max_length=100)
    repair_sop_code: Optional[str] = Field(None, max_length=80)
    repair_checklist_answers: dict[str, Any] = Field(default_factory=dict)
    parts_and_labor_used: List[dict[str, Any]] = Field(default_factory=list)
    serial_changes: List[dict[str, Any]] = Field(default_factory=list)
    bom_details: Optional[str] = None
    software_version_before: Optional[str] = Field(None, max_length=80)
    software_version_after: Optional[str] = Field(None, max_length=80)
    test_results: Optional[str] = None
    evidence_urls: List[str] = Field(default_factory=list)
    requires_ho_approval: bool = False
    outcome: Literal["IN_PROGRESS", "COMPLETED", "BLOCKED"] = "IN_PROGRESS"
    block_reason: Optional[str] = None
    block_owner_id: Optional[int] = None
    next_action: Optional[str] = Field(None, max_length=255)
    revised_eta: Optional[datetime] = None
    customer_update_text: Optional[str] = None

    @field_validator("repair_type")
    @classmethod
    def _v_rep_type(cls, v: str, info) -> str:
        return _require_non_blank(v, info.field_name)

    @field_validator("evidence_urls")
    @classmethod
    def _v_ev(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSRepairExecutionOut(ORMModel):
    id: int
    complaint_id: int
    technical_approval_id: Optional[int] = None
    technician_id: Optional[int] = None
    technician_name: Optional[str] = None
    repair_type: str
    repair_sop_code: Optional[str] = None
    repair_checklist_answers: dict[str, Any] = {}
    parts_and_labor_used: List[dict[str, Any]] = []
    serial_changes: List[dict[str, Any]] = []
    bom_details: Optional[str] = None
    software_version_before: Optional[str] = None
    software_version_after: Optional[str] = None
    test_results: Optional[str] = None
    evidence_urls: List[str] = []
    outcome: str
    block_reason: Optional[str] = None
    block_owner_id: Optional[int] = None
    block_owner_name: Optional[str] = None
    next_action: Optional[str] = None
    revised_eta: Optional[datetime] = None
    target_due_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 12 & 13: PDIR & Delivery Handover
# ---------------------------------------------------------------------------
class VSPDIRCheckSave(BaseModel):
    pdir_checklist: dict[str, Any] = Field(default_factory=dict)
    pdir_passed: bool = False
    safety_check_passed: bool = False
    charging_check_passed: bool = False
    functional_check_passed: bool = False
    road_test_mode: Literal["ROAD_TEST", "ROADSIDE_ALTERNATIVE"] = "ROAD_TEST"
    road_test_distance_km: Optional[float] = Field(None, ge=0)
    road_test_passed: bool = False
    road_test_notes: Optional[str] = None
    evidence_urls: List[str] = Field(default_factory=list)
    sign_off_as_work_manager: bool = False
    work_manager_remarks: Optional[str] = None
    interim_8d_required: bool = False
    interim_8d_ref: Optional[str] = Field(None, max_length=100)
    interim_8d_approved_by_id: Optional[int] = None
    release_decision: Literal["PENDING", "RELEASED", "HOLD"] = "PENDING"

    @field_validator("evidence_urls")
    @classmethod
    def _v_ev(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSPDIRCheckOut(ORMModel):
    id: int
    complaint_id: int
    pdir_checklist: dict[str, Any] = {}
    pdir_passed: bool
    safety_check_passed: bool
    charging_check_passed: bool
    functional_check_passed: bool
    road_test_mode: str
    road_test_distance_km: Optional[float] = None
    road_test_passed: bool
    road_test_notes: Optional[str] = None
    evidence_urls: List[str] = []
    work_manager_id: Optional[int] = None
    work_manager_name: Optional[str] = None
    work_manager_signed_at: Optional[datetime] = None
    work_manager_remarks: Optional[str] = None
    interim_8d_required: bool
    interim_8d_ref: Optional[str] = None
    interim_8d_approved_by_id: Optional[int] = None
    release_decision: str
    created_at: datetime
    updated_at: datetime


class VSDeliveryHandoverSave(BaseModel):
    repair_summary: Optional[str] = None
    delivered_at: Optional[datetime] = None
    delivery_odometer_km: Optional[float] = Field(None, ge=0)
    delivery_soc_pct: Optional[float] = Field(None, ge=0, le=100)
    customer_comments: Optional[str] = None
    customer_signature_data: Optional[str] = None
    customer_acknowledged: bool = False
    commercial_cleared: bool = False
    commercial_clearance_ref: Optional[str] = Field(None, max_length=100)


class VSDeliveryHandoverOut(ORMModel):
    id: int
    complaint_id: int
    repair_summary: Optional[str] = None
    delivered_at: Optional[datetime] = None
    delivery_odometer_km: Optional[float] = None
    delivery_soc_pct: Optional[float] = None
    customer_comments: Optional[str] = None
    customer_signature_data: Optional[str] = None
    customer_acknowledged: bool
    customer_acknowledged_at: Optional[datetime] = None
    ack_token: Optional[str] = None
    commercial_cleared: bool
    commercial_clearance_ref: Optional[str] = None
    commercial_cleared_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 14 & 15: Independent Failed-Part Return, OEM Inspection & RCA/8D
# ---------------------------------------------------------------------------
class VSFailedPartReturnCreate(BaseModel):
    dealer_branch_id: Optional[int] = None
    inv_item_id: Optional[int] = None
    part_name: str = Field(..., min_length=1, max_length=160)
    component_serial_no: Optional[str] = Field(None, max_length=100)
    failure_remarks: str = Field(..., min_length=1)
    photos: List[str] = Field(default_factory=list)
    rma_number: Optional[str] = Field(None, max_length=100)

    @field_validator("part_name", "failure_remarks")
    @classmethod
    def _v_fpr_req(cls, v: str, info) -> str:
        return _require_non_blank(v, info.field_name)

    @field_validator("photos")
    @classmethod
    def _v_photos(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSFailedPartReturnUpdate(BaseModel):
    rma_number: Optional[str] = Field(None, max_length=100)
    carrier_name: Optional[str] = Field(None, max_length=120)
    tracking_no: Optional[str] = Field(None, max_length=120)
    shipped_at: Optional[datetime] = None
    received_at: Optional[datetime] = None
    photos: Optional[List[str]] = None
    failure_remarks: Optional[str] = None
    status: Optional[Literal["OPEN", "RMA_ISSUED", "SHIPPED", "RECEIVED", "INSPECTED", "CLOSED"]] = None

    @field_validator("failure_remarks")
    @classmethod
    def _v_remarks(cls, v: Optional[str], info) -> Optional[str]:
        return _optional_non_blank(v, info.field_name)

    @field_validator("photos")
    @classmethod
    def _v_photos(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        return _validate_attachment_list(v) if v is not None else None


class VSOEMInspectionSave(BaseModel):
    inspector_id: Optional[int] = None
    inspector_name: Optional[str] = Field(None, max_length=120)
    cause_category: Optional[Literal["MANUFACTURING", "SUPPLIER", "INSTALLATION", "REPEAT_FAILURE", "OTHER"]] = None
    findings: Optional[str] = None
    report_url: Optional[str] = Field(None, max_length=500)
    status: Literal["PENDING", "IN_PROGRESS", "COMPLETED"] = "IN_PROGRESS"

    @field_validator("report_url", mode="before")
    @classmethod
    def _v_rep_url(cls, v: Any) -> Any:
        v = _empty_to_none(v)
        return _validate_attachment_url(v) if v is not None else None


class VSOEMInspectionOut(ORMModel):
    id: int
    failed_part_return_id: int
    complaint_id: int
    inspector_id: Optional[int] = None
    inspector_name: Optional[str] = None
    cause_category: Optional[str] = None
    findings: Optional[str] = None
    report_url: Optional[str] = None
    due_date: datetime
    completed_at: Optional[datetime] = None
    status: str
    created_at: datetime
    updated_at: datetime


class VSFailedPartReturnOut(ORMModel):
    id: int
    return_no: str
    complaint_id: int
    breakdown_request_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    vin_chassis_no: Optional[str] = None
    dealer_branch_id: Optional[int] = None
    dealer_branch_name: Optional[str] = None
    inv_item_id: Optional[int] = None
    part_name: str
    component_serial_no: Optional[str] = None
    failure_remarks: str
    photos: List[str] = []
    rma_number: Optional[str] = None
    carrier_name: Optional[str] = None
    tracking_no: Optional[str] = None
    due_date: datetime
    shipped_at: Optional[datetime] = None
    received_at: Optional[datetime] = None
    status: str
    inspection: Optional[VSOEMInspectionOut] = None
    created_at: datetime
    updated_at: datetime


class VSRCA8DCreate(BaseModel):
    inspection_id: Optional[int] = None
    vehicle_component_id: Optional[int] = None
    supplier_id: Optional[int] = None
    severity: Literal["MINOR", "MEDIUM", "MAJOR"] = "MEDIUM"
    containment_action: Optional[str] = None
    root_cause: Optional[str] = None
    corrective_action: Optional[str] = None
    preventive_action: Optional[str] = None
    owner_id: Optional[int] = None
    evidence_urls: List[str] = Field(default_factory=list)
    create_supplier_npd_review: bool = False
    is_repeat_failure: bool = False
    npd_owner_id: Optional[int] = None
    quality_owner_id: Optional[int] = None

    @field_validator("evidence_urls")
    @classmethod
    def _v_ev(cls, v: List[str]) -> List[str]:
        return _validate_attachment_list(v)


class VSRCA8DUpdate(BaseModel):
    containment_action: Optional[str] = None
    root_cause: Optional[str] = None
    corrective_action: Optional[str] = None
    preventive_action: Optional[str] = None
    owner_id: Optional[int] = None
    supplier_id: Optional[int] = None
    evidence_urls: Optional[List[str]] = None
    approve: bool = False
    status: Optional[Literal["OPEN", "CONTAINMENT", "CAPA_IN_PROGRESS", "PENDING_APPROVAL", "CLOSED"]] = None

    @field_validator("evidence_urls")
    @classmethod
    def _v_ev(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        return _validate_attachment_list(v) if v is not None else None


class VSSupplierNPDReviewSave(BaseModel):
    supplier_id: Optional[int] = None
    is_repeat_failure: bool = True
    npd_owner_id: Optional[int] = None
    quality_owner_id: Optional[int] = None
    fmea_updated: bool = False
    fmea_ref: Optional[str] = Field(None, max_length=120)
    capa_closure_verified: bool = False
    notes: Optional[str] = None
    status: Literal["OPEN", "IN_REVIEW", "FMEA_UPDATED", "CLOSED"] = "IN_REVIEW"


class VSSupplierNPDReviewOut(ORMModel):
    id: int
    rca_action_id: int
    supplier_id: Optional[int] = None
    is_repeat_failure: bool
    npd_owner_id: Optional[int] = None
    npd_owner_name: Optional[str] = None
    quality_owner_id: Optional[int] = None
    quality_owner_name: Optional[str] = None
    fmea_updated: bool
    fmea_ref: Optional[str] = None
    capa_closure_verified: bool
    notes: Optional[str] = None
    closed_at: Optional[datetime] = None
    status: str
    created_at: datetime
    updated_at: datetime


class VSRCA8DActionOut(ORMModel):
    id: int
    action_no: str
    complaint_id: int
    inspection_id: Optional[int] = None
    vehicle_component_id: Optional[int] = None
    supplier_id: Optional[int] = None
    supplier_name: Optional[str] = None
    severity: str
    containment_action: Optional[str] = None
    root_cause: Optional[str] = None
    corrective_action: Optional[str] = None
    preventive_action: Optional[str] = None
    owner_id: Optional[int] = None
    owner_name: Optional[str] = None
    due_date: datetime
    evidence_urls: List[str] = []
    approved_by_id: Optional[int] = None
    approved_by_name: Optional[str] = None
    approved_at: Optional[datetime] = None
    closed_at: Optional[datetime] = None
    status: str
    supplier_npd_review: Optional[VSSupplierNPDReviewOut] = None
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stage 16: Updates, Audit Trail, SLA Alerts, Settings & Control Tower
# ---------------------------------------------------------------------------
class VSCustomerUpdateCreate(BaseModel):
    channel: Literal["PHONE", "EMAIL", "IN_PERSON", "PORTAL"] = "PHONE"
    update_text: str = Field(..., min_length=1)
    next_update_due_at: Optional[datetime] = None

    @field_validator("update_text")
    @classmethod
    def _v_txt(cls, v: str, info) -> str:
        return _require_non_blank(v, info.field_name)


class VSCustomerUpdateOut(ORMModel):
    id: int
    complaint_id: int
    breakdown_request_id: Optional[int] = None
    channel: str
    update_text: str
    next_update_due_at: Optional[datetime] = None
    logged_by_id: Optional[int] = None
    logged_by_name: Optional[str] = None
    created_at: datetime


class VSWorkflowAuditLogOut(ORMModel):
    id: int
    complaint_id: Optional[int] = None
    breakdown_request_id: Optional[int] = None
    entity_type: str
    entity_id: Optional[int] = None
    action: str
    from_value: Optional[str] = None
    to_value: Optional[str] = None
    notes: Optional[str] = None
    actor_id: Optional[int] = None
    actor_name: str
    created_at: datetime


class VSWorkflowSLAAlertOut(ORMModel):
    id: int
    complaint_id: Optional[int] = None
    breakdown_request_id: Optional[int] = None
    alert_key: str
    stage: str
    level: str
    message: str
    triggered_at: datetime
    acknowledged_by_id: Optional[int] = None
    acknowledged_at: Optional[datetime] = None


class VSWorkflowSettingsSave(BaseModel):
    sla_calendar_mode: Literal["CALENDAR", "BUSINESS_HOURS"] = "CALENDAR"
    working_hours_start: str = Field("09:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    working_hours_end: str = Field("18:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    working_days: List[int] = Field(default_factory=lambda: [0, 1, 2, 3, 4, 5])
    sla_pause_on_warranty_pending: bool = True
    sla_pause_on_customer_consent: bool = True
    sla_pause_on_parts_wait: bool = False
    center_fir_target_minutes: int = Field(30, ge=1)
    offsite_fir_target_minutes: int = Field(120, ge=1)
    diagnosis_target_hours: int = Field(4, ge=1)
    oem_rca_target_hours: int = Field(24, ge=1)
    warranty_target_hours: int = Field(2, ge=1)
    ho_approval_target_hours: int = Field(24, ge=1)
    dispatch_min_hours: int = Field(24, ge=1)
    dispatch_max_hours: int = Field(72, ge=1)
    downtime_review_hours: int = Field(48, ge=1)
    loaner_eligibility_days: Optional[int] = Field(None, ge=1)
    failed_part_return_days: int = Field(7, ge=1)
    failed_part_return_day_type: Literal["CALENDAR", "WORKING"] = "CALENDAR"
    oem_inspection_working_days: int = Field(7, ge=1)
    rca_minor_days: int = Field(2, ge=1)
    rca_medium_days: int = Field(7, ge=1)
    rca_major_days: int = Field(15, ge=1)


class VSWorkflowSettingsOut(ORMModel):
    id: int
    sla_calendar_mode: str
    working_hours_start: str
    working_hours_end: str
    working_days: List[int]
    sla_pause_on_warranty_pending: bool
    sla_pause_on_customer_consent: bool
    sla_pause_on_parts_wait: bool
    center_fir_target_minutes: int
    offsite_fir_target_minutes: int
    diagnosis_target_hours: int
    oem_rca_target_hours: int
    warranty_target_hours: int
    ho_approval_target_hours: int
    dispatch_min_hours: int
    dispatch_max_hours: int
    downtime_review_hours: int
    loaner_eligibility_days: Optional[int] = None
    failed_part_return_days: int
    failed_part_return_day_type: str
    oem_inspection_working_days: int
    rca_minor_days: int
    rca_medium_days: int
    rca_major_days: int
    updated_at: datetime


class VSWorkflowCaseOut(BaseModel):
    complaint_id: int
    complaint_no: str
    job_card_status: str
    breakdown_request: VSBreakdownRequestOut
    fir: Optional[VSJobCardFIROut] = None
    diagnosis_runs: List[VSDiagnosticSOPRunOut] = []
    oem_escalations: List[VSOEMEscalationOut] = []
    warranty_assessment: Optional[VSWarrantyAssessmentOut] = None
    estimates: List[VSServiceEstimateOut] = []
    technical_approvals: List[VSTechnicalApprovalOut] = []
    part_reservations: List[VSPartReservationOut] = []
    sourcing_requests: List[VSPartSourcingRequestOut] = []
    part_dispatches: List[VSPartDispatchOut] = []
    downtime_review: Optional[VSDowntimeSupportReviewOut] = None
    repair_execution: Optional[VSRepairExecutionOut] = None
    pdir_check: Optional[VSPDIRCheckOut] = None
    delivery_handover: Optional[VSDeliveryHandoverOut] = None
    failed_part_returns: List[VSFailedPartReturnOut] = []
    rca_8d_actions: List[VSRCA8DActionOut] = []
    customer_updates: List[VSCustomerUpdateOut] = []
    audit_logs: List[VSWorkflowAuditLogOut] = []
    sla_alerts: List[VSWorkflowSLAAlertOut] = []
    downtime_hours: float
    is_over_48h: bool


class VSControlTowerSummary(BaseModel):
    total_cases: int
    sla_breaches: int
    downtime_over_48h: int
    repeat_complaints: int
    overdue_rca_8d: int
    open_quality_actions: int


class VSRecurringComponentOut(BaseModel):
    component_label: str
    component_type: str
    count: int


class VSControlTowerItemOut(BaseModel):
    breakdown_request_id: int
    request_no: str
    complaint_id: Optional[int] = None
    complaint_no: Optional[str] = None
    job_card_status: Optional[str] = None
    priority: str
    report_channel: str
    customer_name: str
    vehicle_reg_no: Optional[str] = None
    vin_chassis_no: Optional[str] = None
    retrofit_kit_no: Optional[str] = None
    battery_serial_no: Optional[str] = None
    motor_serial_no: Optional[str] = None
    workflow_stage: str
    current_owner_name: Optional[str] = None
    next_action: Optional[str] = None
    next_action_due_at: Optional[datetime] = None
    sla_status: str
    warranty_decision: Optional[str] = None
    consent_status: Optional[str] = None
    ho_approval_decision: Optional[str] = None
    part_availability: Optional[str] = None
    part_eta: Optional[str] = None
    downtime_hours: float
    is_over_48h: bool
    is_repeat_complaint: bool
    latest_customer_update: Optional[str] = None
    latest_customer_update_at: Optional[datetime] = None
    open_oem_count: int
    open_return_count: int
    open_rca_count: int
    overdue_rca_count: int
    is_closed: bool


class VSControlTowerOut(BaseModel):
    summary: VSControlTowerSummary
    recurring_components: List[VSRecurringComponentOut] = []
    items: List[VSControlTowerItemOut] = []
