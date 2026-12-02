from datetime import date, datetime
from typing import TYPE_CHECKING, Any, List, Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.application import Application
    from app.models.branch import Branch
    from app.models.inventory import InvIssue, InvItem, InvPurchaseRequest, InvStore, InvSupplier
    from app.models.user import User
    from app.models.vehicle_service import VSComplaint, VSKit, VSVehicle, VSVehicleComponent


class VSBreakdownRequest(Base):
    """Stage 1: Customer/Dealer/RSA/Call Center breakdown intake linked to ERP Job Card."""

    __tablename__ = "vs_breakdown_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    request_no: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    report_channel: Mapped[str] = mapped_column(String(30), default="CALL_CENTER", nullable=False, index=True)
    priority: Mapped[str] = mapped_column(String(20), default="P1", nullable=False, index=True)

    customer_application_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("applications.id", ondelete="SET NULL"), nullable=True, index=True
    )
    service_center_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("branches.id", ondelete="SET NULL"), nullable=True, index=True
    )
    vehicle_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True, index=True
    )
    kit_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_kits.id", ondelete="SET NULL"), nullable=True, index=True
    )
    complaint_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="SET NULL"), unique=True, nullable=True, index=True
    )
    assigned_advisor_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    current_owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    customer_name: Mapped[str] = mapped_column(String(120), nullable=False)
    customer_phone: Mapped[str] = mapped_column(String(20), nullable=False)
    reported_by_name: Mapped[str] = mapped_column(String(120), nullable=False)
    reported_by_phone: Mapped[str] = mapped_column(String(20), nullable=False)

    vin_chassis_no: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    vehicle_reg_no: Mapped[Optional[str]] = mapped_column(String(40), nullable=True, index=True)
    retrofit_kit_no: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    battery_serial_no: Mapped[Optional[str]] = mapped_column(String(100), nullable=True, index=True)
    motor_serial_no: Mapped[Optional[str]] = mapped_column(String(100), nullable=True, index=True)

    breakdown_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    breakdown_location: Mapped[str] = mapped_column(String(500), nullable=False)
    gps_latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    gps_longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    odometer_km: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    battery_soc_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    voc_description: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_urls: Mapped[List[str]] = mapped_column(JSON, default=list, server_default="[]", nullable=False)

    response_timer_started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    downtime_started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    workflow_stage: Mapped[str] = mapped_column(
        String(40), default="BREAKDOWN_RECEIVED", nullable=False, index=True
    )
    next_action: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    next_action_due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    sla_paused: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    sla_paused_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    sla_paused_total_seconds: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)

    is_closed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False, index=True)
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    customer_application: Mapped[Optional["Application"]] = relationship("Application", lazy="joined")
    service_center: Mapped[Optional["Branch"]] = relationship("Branch", lazy="joined")
    vehicle: Mapped[Optional["VSVehicle"]] = relationship("VSVehicle", lazy="joined")
    kit: Mapped[Optional["VSKit"]] = relationship("VSKit", lazy="joined")
    complaint: Mapped[Optional["VSComplaint"]] = relationship("VSComplaint", lazy="joined")
    assigned_advisor: Mapped[Optional["User"]] = relationship(
        "User", foreign_keys=[assigned_advisor_id], lazy="joined"
    )
    current_owner: Mapped[Optional["User"]] = relationship(
        "User", foreign_keys=[current_owner_id], lazy="joined"
    )


class VSJobCardFIR(Base):
    """Stage 2: First Information Report attached to the ERP Job Card."""

    __tablename__ = "vs_job_card_firs"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    breakdown_request_id: Mapped[int] = mapped_column(
        ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    technician_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    service_mode: Mapped[str] = mapped_column(String(20), default="CENTER", nullable=False)
    initial_observations: Mapped[str] = mapped_column(Text, nullable=False)
    odometer_km: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    battery_soc_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    fault_codes: Mapped[List[str]] = mapped_column(JSON, default=list, server_default="[]", nullable=False)
    evidence_urls: Mapped[List[str]] = mapped_column(JSON, default=list, server_default="[]", nullable=False)

    target_due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    sla_status: Mapped[str] = mapped_column(String(20), default="ON_TRACK", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    technician: Mapped[Optional["User"]] = relationship("User", lazy="joined")


class VSDiagnosticSOPTemplate(Base):
    """Configurable P1/P2 Diagnostic SOP definitions (start empty until client configures)."""

    __tablename__ = "vs_diagnostic_sop_templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    priority_scope: Mapped[str] = mapped_column(String(20), default="ALL", nullable=False)
    version: Mapped[str] = mapped_column(String(30), default="1.0", nullable=False)
    checklist_schema: Mapped[List[dict[str, Any]]] = mapped_column(
        JSON, default=list, server_default="[]", nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    __table_args__ = (UniqueConstraint("code", "version", name="uq_vs_sop_code_version"),)


class VSDiagnosticSOPRun(Base):
    """Stage 3: Executed diagnostic SOP checklist and resolution decision."""

    __tablename__ = "vs_diagnostic_sop_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    template_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_diagnostic_sop_templates.id", ondelete="SET NULL"), nullable=True
    )
    sop_code: Mapped[str] = mapped_column(String(60), nullable=False)
    sop_version: Mapped[str] = mapped_column(String(30), nullable=False)
    technician_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    checklist_answers: Mapped[dict[str, Any]] = mapped_column(
        JSON, default=dict, server_default="{}", nullable=False
    )
    test_results: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    observations: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_urls: Mapped[List[str]] = mapped_column(JSON, default=list, server_default="[]", nullable=False)
    target_due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    outcome: Mapped[str] = mapped_column(String(20), default="PENDING", nullable=False)
    is_complete: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    technician: Mapped[Optional["User"]] = relationship("User", lazy="joined")
    template: Mapped[Optional["VSDiagnosticSOPTemplate"]] = relationship("VSDiagnosticSOPTemplate", lazy="joined")


class VSOEMEscalation(Base):
    """Stage 4: OEM Engineering escalation for unresolved diagnoses (24h RCA target)."""

    __tablename__ = "vs_oem_escalations"

    id: Mapped[int] = mapped_column(primary_key=True)
    escalation_no: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    breakdown_request_id: Mapped[int] = mapped_column(
        ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), index=True, nullable=False
    )
    vehicle_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True, index=True
    )
    diagnosis_run_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_diagnostic_sop_runs.id", ondelete="SET NULL"), nullable=True
    )
    oem_owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    oem_contact_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    oem_contact_email: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    investigation_evidence: Mapped[List[str]] = mapped_column(
        JSON, default=list, server_default="[]", nullable=False
    )
    preliminary_cause: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    initial_rca_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    escalated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    same_day_due_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    rca_submitted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    next_decision_note: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="OPEN", nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    oem_owner: Mapped[Optional["User"]] = relationship("User", lazy="joined")


class VSWarrantyAssessment(Base):
    """Stage 5: Warranty eligibility evaluation (2h post-preliminary RCA)."""

    __tablename__ = "vs_warranty_assessments"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    vehicle_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True
    )
    affected_component_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_vehicle_components.id", ondelete="SET NULL"), nullable=True
    )
    kit_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_kits.id", ondelete="SET NULL"), nullable=True
    )
    bom_reference: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    checklist_answers: Mapped[dict[str, Any]] = mapped_column(
        JSON, default=dict, server_default="{}", nullable=False
    )
    decision: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False, index=True)
    decision_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    approver_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    decided_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    pending_owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    pending_due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    supporting_docs: Mapped[List[str]] = mapped_column(JSON, default=list, server_default="[]", nullable=False)
    oem_warranty_auth_requested_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    oem_warranty_auth_status: Mapped[str] = mapped_column(String(30), default="NOT_REQUIRED", nullable=False)
    oem_warranty_auth_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    target_due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    approver: Mapped[Optional["User"]] = relationship("User", foreign_keys=[approver_id], lazy="joined")
    pending_owner: Mapped[Optional["User"]] = relationship("User", foreign_keys=[pending_owner_id], lazy="joined")


class VSServiceEstimate(Base):
    """Stage 6: Proforma / price estimate & customer consent for chargeable repairs."""

    __tablename__ = "vs_service_estimates"

    id: Mapped[int] = mapped_column(primary_key=True)
    estimate_no: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    subtotal_parts: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    subtotal_labor: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    tax_amount: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    total_amount: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)

    consent_status: Mapped[str] = mapped_column(String(30), default="DRAFT", nullable=False, index=True)
    sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    customer_decision_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    consent_evidence_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    consent_remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    consent_token: Mapped[Optional[str]] = mapped_column(String(64), unique=True, index=True, nullable=True)
    recorded_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    lines: Mapped[List["VSServiceEstimateLine"]] = relationship(
        "VSServiceEstimateLine", back_populates="estimate", cascade="all, delete-orphan", lazy="selectin"
    )


class VSServiceEstimateLine(Base):
    __tablename__ = "vs_service_estimate_lines"

    id: Mapped[int] = mapped_column(primary_key=True)
    estimate_id: Mapped[int] = mapped_column(
        ForeignKey("vs_service_estimates.id", ondelete="CASCADE"), index=True, nullable=False
    )
    line_type: Mapped[str] = mapped_column(String(20), default="PART", nullable=False)
    inv_item_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_items.id", ondelete="SET NULL"), nullable=True
    )
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    qty: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    unit_price: Mapped[float] = mapped_column(Numeric(14, 2), default=0, nullable=False)
    tax_pct: Mapped[float] = mapped_column(Numeric(5, 2), default=0, nullable=False)
    line_total: Mapped[float] = mapped_column(Numeric(14, 2), default=0, nullable=False)

    estimate: Mapped["VSServiceEstimate"] = relationship("VSServiceEstimate", back_populates="lines")


class VSTechnicalApproval(Base):
    """Stage 7: Head Office technical approval (independent from warranty & consent)."""

    __tablename__ = "vs_technical_approvals"

    id: Mapped[int] = mapped_column(primary_key=True)
    approval_no: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    change_category: Mapped[str] = mapped_column(String(40), nullable=False)
    proposed_repair: Mapped[str] = mapped_column(Text, nullable=False)
    technical_reason: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_rca_evidence: Mapped[List[str]] = mapped_column(
        JSON, default=list, server_default="[]", nullable=False
    )
    requested_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    approver_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    decision: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False, index=True)
    comments: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    target_due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    decided_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    approver: Mapped[Optional["User"]] = relationship("User", foreign_keys=[approver_id], lazy="joined")
    requested_by: Mapped[Optional["User"]] = relationship("User", foreign_keys=[requested_by_id], lazy="joined")


class VSPartReservation(Base):
    """Stage 8: Spare-parts availability check and VIN-level inventory reservation."""

    __tablename__ = "vs_part_reservations"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    vehicle_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True
    )
    vin_chassis_no: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    inv_item_id: Mapped[int] = mapped_column(
        ForeignKey("inv_items.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    store_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_stores.id", ondelete="SET NULL"), nullable=True, index=True
    )
    location_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_locations.id", ondelete="SET NULL"), nullable=True
    )
    bin_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_bins.id", ondelete="SET NULL"), nullable=True
    )
    qty_required: Mapped[float] = mapped_column(Float, nullable=False)
    qty_reserved: Mapped[float] = mapped_column(Float, default=0.0, server_default="0", nullable=False)
    compatibility_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    inv_issue_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_issues.id", ondelete="SET NULL"), nullable=True
    )
    status: Mapped[str] = mapped_column(String(30), default="SHORTAGE", nullable=False, index=True)
    reserved_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    item: Mapped["InvItem"] = relationship("InvItem", lazy="joined")
    store: Mapped[Optional["InvStore"]] = relationship("InvStore", lazy="joined")


class VSPartSourcingRequest(Base):
    """Stage 8 (Shortage path): Sourcing or production request when center stock is unavailable."""

    __tablename__ = "vs_part_sourcing_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    sourcing_no: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    reservation_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_part_reservations.id", ondelete="SET NULL"), nullable=True
    )
    inv_item_id: Mapped[int] = mapped_column(ForeignKey("inv_items.id", ondelete="RESTRICT"), nullable=False)
    qty: Mapped[float] = mapped_column(Float, nullable=False)
    sourcing_type: Mapped[str] = mapped_column(String(30), default="PURCHASE", nullable=False)
    inv_purchase_request_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_purchase_requests.id", ondelete="SET NULL"), nullable=True
    )
    owner_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    expected_available_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    customer_updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="OPEN", nullable=False, index=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    owner: Mapped[Optional["User"]] = relationship("User", lazy="joined")
    item: Mapped["InvItem"] = relationship("InvItem", lazy="joined")


class VSPartDispatch(Base):
    """Stage 9: Parts dispatch and dealer receipt tracking (24-72h SLA)."""

    __tablename__ = "vs_part_dispatches"

    id: Mapped[int] = mapped_column(primary_key=True)
    dispatch_no: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    sourcing_request_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_part_sourcing_requests.id", ondelete="SET NULL"), nullable=True
    )
    source_type: Mapped[str] = mapped_column(String(30), default="STORES", nullable=False)
    carrier_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    tracking_no: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    part_available_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    target_min_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    target_max_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    dispatched_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    expected_delivery_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    received_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    qty_dispatched: Mapped[float] = mapped_column(Float, nullable=False)
    qty_received: Mapped[float] = mapped_column(Float, default=0.0, server_default="0", nullable=False)
    revised_completion_eta: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class VSDowntimeSupportReview(Base):
    """Stage 10: Priority support review when vehicle downtime exceeds 48 hours."""

    __tablename__ = "vs_downtime_support_reviews"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    triggered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    standby_vehicle_assessed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    charger_support_assessed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    goodwill_assessed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    support_details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    loaner_requested: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    loaner_status: Mapped[str] = mapped_column(String(30), default="NONE", nullable=False)
    loaner_approver_1_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    loaner_approved_1_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    loaner_approver_1_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    loaner_approver_2_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    loaner_approved_2_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    loaner_approver_2_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    next_customer_update_due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="OPEN", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    approver_1: Mapped[Optional["User"]] = relationship("User", foreign_keys=[loaner_approver_1_id], lazy="joined")
    approver_2: Mapped[Optional["User"]] = relationship("User", foreign_keys=[loaner_approver_2_id], lazy="joined")


class VSRepairExecution(Base):
    """Stage 11: Approved repair execution, BOM/serial/firmware traceability."""

    __tablename__ = "vs_repair_executions"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    technical_approval_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_technical_approvals.id", ondelete="SET NULL"), nullable=True
    )
    technician_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    repair_type: Mapped[str] = mapped_column(String(100), nullable=False)
    repair_sop_code: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    repair_checklist_answers: Mapped[dict[str, Any]] = mapped_column(
        JSON, default=dict, server_default="{}", nullable=False
    )
    parts_and_labor_used: Mapped[List[dict[str, Any]]] = mapped_column(
        JSON, default=list, server_default="[]", nullable=False
    )
    serial_changes: Mapped[List[dict[str, Any]]] = mapped_column(
        JSON, default=list, server_default="[]", nullable=False
    )
    bom_details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    software_version_before: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    software_version_after: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    test_results: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_urls: Mapped[List[str]] = mapped_column(JSON, default=list, server_default="[]", nullable=False)
    outcome: Mapped[str] = mapped_column(String(30), default="IN_PROGRESS", nullable=False)
    block_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    block_owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    next_action: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    revised_eta: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    target_due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    technician: Mapped[Optional["User"]] = relationship("User", foreign_keys=[technician_id], lazy="joined")
    block_owner: Mapped[Optional["User"]] = relationship("User", foreign_keys=[block_owner_id], lazy="joined")


class VSPDIRCheck(Base):
    """Stage 12: PDIR, safety, charging, functional, road test & Work Manager sign-off."""

    __tablename__ = "vs_pdir_checks"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    pdir_checklist: Mapped[dict[str, Any]] = mapped_column(
        JSON, default=dict, server_default="{}", nullable=False
    )
    pdir_passed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    safety_check_passed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    charging_check_passed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    functional_check_passed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    road_test_mode: Mapped[str] = mapped_column(String(30), default="ROAD_TEST", nullable=False)
    road_test_distance_km: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    road_test_passed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    road_test_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_urls: Mapped[List[str]] = mapped_column(JSON, default=list, server_default="[]", nullable=False)

    work_manager_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    work_manager_signed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    work_manager_remarks: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    interim_8d_required: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    interim_8d_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    interim_8d_approved_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    release_decision: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    work_manager: Mapped[Optional["User"]] = relationship("User", foreign_keys=[work_manager_id], lazy="joined")
    interim_8d_approver: Mapped[Optional["User"]] = relationship(
        "User", foreign_keys=[interim_8d_approved_by_id], lazy="joined"
    )


class VSDeliveryHandover(Base):
    """Stage 13: Vehicle delivery handover, commercial clearance, and customer sign-off."""

    __tablename__ = "vs_delivery_handovers"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    repair_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivery_odometer_km: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    delivery_soc_pct: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    customer_comments: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    customer_signature_data: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    customer_acknowledged: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    customer_acknowledged_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    ack_token: Mapped[Optional[str]] = mapped_column(String(64), unique=True, index=True, nullable=True)

    commercial_cleared: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    commercial_clearance_ref: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    commercial_cleared_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    commercial_cleared_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class VSFailedPartReturn(Base):
    """Stage 14: Independent failed-part return & RMA tracking (stays open after JC close)."""

    __tablename__ = "vs_failed_part_returns"

    id: Mapped[int] = mapped_column(primary_key=True)
    return_no: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    breakdown_request_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_breakdown_requests.id", ondelete="SET NULL"), nullable=True, index=True
    )
    vehicle_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True, index=True
    )
    vin_chassis_no: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    dealer_branch_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("branches.id", ondelete="SET NULL"), nullable=True
    )
    inv_item_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_items.id", ondelete="SET NULL"), nullable=True
    )
    part_name: Mapped[str] = mapped_column(String(160), nullable=False)
    component_serial_no: Mapped[Optional[str]] = mapped_column(String(100), nullable=True, index=True)
    failure_remarks: Mapped[str] = mapped_column(Text, nullable=False)
    photos: Mapped[List[str]] = mapped_column(JSON, default=list, server_default="[]", nullable=False)
    rma_number: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    carrier_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    tracking_no: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    due_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    shipped_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    received_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="OPEN", nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    inspection: Mapped[Optional["VSOEMInspection"]] = relationship(
        "VSOEMInspection", back_populates="failed_part_return", uselist=False, lazy="joined"
    )
    dealer_branch: Mapped[Optional["Branch"]] = relationship("Branch", lazy="joined")


class VSOEMInspection(Base):
    """Stage 14b: OEM failed-part inspection (7 working days target)."""

    __tablename__ = "vs_oem_inspections"

    id: Mapped[int] = mapped_column(primary_key=True)
    failed_part_return_id: Mapped[int] = mapped_column(
        ForeignKey("vs_failed_part_returns.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    inspector_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    inspector_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    cause_category: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    findings: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    report_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    due_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    failed_part_return: Mapped["VSFailedPartReturn"] = relationship(
        "VSFailedPartReturn", back_populates="inspection"
    )


class VSRCA8DAction(Base):
    """Stage 15: Independent RCA/8D CAPA lifecycle (Minor 2d, Medium 1w, Major 15d)."""

    __tablename__ = "vs_rca_8d_actions"

    id: Mapped[int] = mapped_column(primary_key=True)
    action_no: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    inspection_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_oem_inspections.id", ondelete="SET NULL"), nullable=True
    )
    vehicle_component_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_vehicle_components.id", ondelete="SET NULL"), nullable=True
    )
    supplier_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_suppliers.id", ondelete="SET NULL"), nullable=True, index=True
    )
    severity: Mapped[str] = mapped_column(String(20), default="MEDIUM", nullable=False, index=True)
    containment_action: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    root_cause: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    corrective_action: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    preventive_action: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    due_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    evidence_urls: Mapped[List[str]] = mapped_column(JSON, default=list, server_default="[]", nullable=False)
    approved_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="OPEN", nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    owner: Mapped[Optional["User"]] = relationship("User", foreign_keys=[owner_id], lazy="joined")
    approved_by: Mapped[Optional["User"]] = relationship("User", foreign_keys=[approved_by_id], lazy="joined")
    supplier: Mapped[Optional["InvSupplier"]] = relationship("InvSupplier", lazy="joined")
    supplier_npd_review: Mapped[Optional["VSSupplierNPDReview"]] = relationship(
        "VSSupplierNPDReview", back_populates="rca_action", uselist=False, lazy="joined"
    )


class VSSupplierNPDReview(Base):
    """Stage 15b: Repeat-failure supplier RCA, NPD/Quality ownership & FMEA update."""

    __tablename__ = "vs_supplier_npd_reviews"

    id: Mapped[int] = mapped_column(primary_key=True)
    rca_action_id: Mapped[int] = mapped_column(
        ForeignKey("vs_rca_8d_actions.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    supplier_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_suppliers.id", ondelete="SET NULL"), nullable=True
    )
    is_repeat_failure: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    npd_owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    quality_owner_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    fmea_updated: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    fmea_ref: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    capa_closure_verified: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    closed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="OPEN", nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    rca_action: Mapped["VSRCA8DAction"] = relationship("VSRCA8DAction", back_populates="supplier_npd_review")
    npd_owner: Mapped[Optional["User"]] = relationship("User", foreign_keys=[npd_owner_id], lazy="joined")
    quality_owner: Mapped[Optional["User"]] = relationship("User", foreign_keys=[quality_owner_id], lazy="joined")


class VSCustomerUpdateLog(Base):
    """Stage 10 & 16: Auditable customer update log."""

    __tablename__ = "vs_customer_update_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), index=True, nullable=False
    )
    breakdown_request_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), nullable=True, index=True
    )
    channel: Mapped[str] = mapped_column(String(30), default="PHONE", nullable=False)
    update_text: Mapped[str] = mapped_column(Text, nullable=False)
    next_update_due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    logged_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    logged_by: Mapped[Optional["User"]] = relationship("User", lazy="joined")


class VSWorkflowAuditLog(Base):
    """Stage 16: Immutable audit trail of all decisions, approvals, and workflow changes."""

    __tablename__ = "vs_workflow_audit_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=True, index=True
    )
    breakdown_request_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), nullable=True, index=True
    )
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    from_value: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    to_value: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    actor_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    actor_name: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class VSWorkflowSLAAlert(Base):
    """Deduplicated SLA risk, breach, and >48h downtime alerts."""

    __tablename__ = "vs_workflow_sla_alerts"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=True, index=True
    )
    breakdown_request_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), nullable=True, index=True
    )
    alert_key: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    stage: Mapped[str] = mapped_column(String(40), nullable=False)
    level: Mapped[str] = mapped_column(String(30), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    triggered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    acknowledged_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    acknowledged_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class VSWorkflowSettings(Base):
    """Configurable SLA, business-day, and loaner policy settings (singleton id=1)."""

    __tablename__ = "vs_workflow_settings"

    id: Mapped[int] = mapped_column(primary_key=True)
    sla_calendar_mode: Mapped[str] = mapped_column(String(30), default="CALENDAR", nullable=False)
    working_hours_start: Mapped[str] = mapped_column(String(10), default="09:00", nullable=False)
    working_hours_end: Mapped[str] = mapped_column(String(10), default="18:00", nullable=False)
    working_days: Mapped[List[int]] = mapped_column(
        JSON, default=lambda: [0, 1, 2, 3, 4, 5], server_default="[0,1,2,3,4,5]", nullable=False
    )
    sla_pause_on_warranty_pending: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="1", nullable=False
    )
    sla_pause_on_customer_consent: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="1", nullable=False
    )
    sla_pause_on_parts_wait: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="0", nullable=False
    )

    center_fir_target_minutes: Mapped[int] = mapped_column(Integer, default=30, server_default="30", nullable=False)
    offsite_fir_target_minutes: Mapped[int] = mapped_column(Integer, default=120, server_default="120", nullable=False)
    diagnosis_target_hours: Mapped[int] = mapped_column(Integer, default=4, server_default="4", nullable=False)
    oem_rca_target_hours: Mapped[int] = mapped_column(Integer, default=24, server_default="24", nullable=False)
    warranty_target_hours: Mapped[int] = mapped_column(Integer, default=2, server_default="2", nullable=False)
    ho_approval_target_hours: Mapped[int] = mapped_column(Integer, default=24, server_default="24", nullable=False)
    dispatch_min_hours: Mapped[int] = mapped_column(Integer, default=24, server_default="24", nullable=False)
    dispatch_max_hours: Mapped[int] = mapped_column(Integer, default=72, server_default="72", nullable=False)
    downtime_review_hours: Mapped[int] = mapped_column(Integer, default=48, server_default="48", nullable=False)
    loaner_eligibility_days: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    failed_part_return_days: Mapped[int] = mapped_column(Integer, default=7, server_default="7", nullable=False)
    failed_part_return_day_type: Mapped[str] = mapped_column(String(20), default="CALENDAR", nullable=False)
    oem_inspection_working_days: Mapped[int] = mapped_column(Integer, default=7, server_default="7", nullable=False)
    rca_minor_days: Mapped[int] = mapped_column(Integer, default=2, server_default="2", nullable=False)
    rca_medium_days: Mapped[int] = mapped_column(Integer, default=7, server_default="7", nullable=False)
    rca_major_days: Mapped[int] = mapped_column(Integer, default=15, server_default="15", nullable=False)

    updated_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
