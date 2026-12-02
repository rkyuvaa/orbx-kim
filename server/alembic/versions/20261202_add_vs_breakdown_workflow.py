"""Add Konwert Vehicle Service 16-stage breakdown, warranty & quality workflow tables

Revision ID: 20261202_vs_breakdown_wf
Revises: 20261201_fix_is_archived_bool
Create Date: 2026-12-02
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261202_vs_breakdown_wf"
down_revision: Union[str, None] = "20261201_fix_is_archived_bool"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing = set(inspector.get_table_names())

    # 1. Add reserved_qty to inv_stock_balances for Stage 8 VIN stock reservations
    if "inv_stock_balances" in existing:
        bal_cols = {c["name"] for c in inspector.get_columns("inv_stock_balances")}
        if "reserved_qty" not in bal_cols:
            op.add_column(
                "inv_stock_balances",
                sa.Column("reserved_qty", sa.Float(), server_default="0", nullable=False),
            )

    def create(name: str, *cols, **kw) -> bool:
        if name in existing:
            return False
        op.create_table(name, *cols, **kw)
        return True

    if create(
        "vs_breakdown_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("request_no", sa.String(64), nullable=False),
        sa.Column("report_channel", sa.String(30), nullable=False, server_default="CALL_CENTER"),
        sa.Column("priority", sa.String(20), nullable=False, server_default="P1"),
        sa.Column("customer_application_id", sa.Integer(), sa.ForeignKey("applications.id", ondelete="SET NULL"), nullable=True),
        sa.Column("service_center_id", sa.Integer(), sa.ForeignKey("branches.id", ondelete="SET NULL"), nullable=True),
        sa.Column("vehicle_id", sa.Integer(), sa.ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True),
        sa.Column("kit_id", sa.Integer(), sa.ForeignKey("vs_kits.id", ondelete="SET NULL"), nullable=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="SET NULL"), nullable=True),
        sa.Column("assigned_advisor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("current_owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("customer_name", sa.String(120), nullable=False),
        sa.Column("customer_phone", sa.String(20), nullable=False),
        sa.Column("reported_by_name", sa.String(120), nullable=False),
        sa.Column("reported_by_phone", sa.String(20), nullable=False),
        sa.Column("vin_chassis_no", sa.String(80), nullable=True),
        sa.Column("vehicle_reg_no", sa.String(40), nullable=True),
        sa.Column("retrofit_kit_no", sa.String(80), nullable=True),
        sa.Column("battery_serial_no", sa.String(100), nullable=True),
        sa.Column("motor_serial_no", sa.String(100), nullable=True),
        sa.Column("breakdown_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("breakdown_location", sa.String(500), nullable=False),
        sa.Column("gps_latitude", sa.Float(), nullable=True),
        sa.Column("gps_longitude", sa.Float(), nullable=True),
        sa.Column("odometer_km", sa.Float(), nullable=True),
        sa.Column("battery_soc_pct", sa.Float(), nullable=True),
        sa.Column("voc_description", sa.Text(), nullable=False),
        sa.Column("evidence_urls", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("response_timer_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("downtime_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("workflow_stage", sa.String(40), nullable=False, server_default="BREAKDOWN_RECEIVED"),
        sa.Column("next_action", sa.String(255), nullable=True),
        sa.Column("next_action_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("sla_paused", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("sla_paused_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("sla_paused_total_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_closed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_br_request_no", "vs_breakdown_requests", ["request_no"], unique=True)
        op.create_index("ix_vs_br_complaint_id", "vs_breakdown_requests", ["complaint_id"], unique=True)
        op.create_index("ix_vs_br_vin", "vs_breakdown_requests", ["vin_chassis_no"])
        op.create_index("ix_vs_br_reg", "vs_breakdown_requests", ["vehicle_reg_no"])
        op.create_index("ix_vs_br_kit", "vs_breakdown_requests", ["retrofit_kit_no"])
        op.create_index("ix_vs_br_bat", "vs_breakdown_requests", ["battery_serial_no"])
        op.create_index("ix_vs_br_mot", "vs_breakdown_requests", ["motor_serial_no"])
        op.create_index("ix_vs_br_stage", "vs_breakdown_requests", ["workflow_stage"])

    if create(
        "vs_job_card_firs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("breakdown_request_id", sa.Integer(), sa.ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), nullable=False),
        sa.Column("technician_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("service_mode", sa.String(20), nullable=False, server_default="CENTER"),
        sa.Column("initial_observations", sa.Text(), nullable=False),
        sa.Column("odometer_km", sa.Float(), nullable=True),
        sa.Column("battery_soc_pct", sa.Float(), nullable=True),
        sa.Column("fault_codes", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("evidence_urls", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("target_due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("sla_status", sa.String(20), nullable=False, server_default="ON_TRACK"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_fir_complaint_id", "vs_job_card_firs", ["complaint_id"], unique=True)
        op.create_index("ix_vs_fir_br_id", "vs_job_card_firs", ["breakdown_request_id"], unique=True)

    if create(
        "vs_diagnostic_sop_templates",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(60), nullable=False),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("priority_scope", sa.String(20), nullable=False, server_default="ALL"),
        sa.Column("version", sa.String(30), nullable=False, server_default="1.0"),
        sa.Column("checklist_schema", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("code", "version", name="uq_vs_sop_code_version"),
    ):
        op.create_index("ix_vs_sop_tpl_code", "vs_diagnostic_sop_templates", ["code"])

    if create(
        "vs_diagnostic_sop_runs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("template_id", sa.Integer(), sa.ForeignKey("vs_diagnostic_sop_templates.id", ondelete="SET NULL"), nullable=True),
        sa.Column("sop_code", sa.String(60), nullable=False),
        sa.Column("sop_version", sa.String(30), nullable=False),
        sa.Column("technician_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("checklist_answers", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("test_results", sa.Text(), nullable=True),
        sa.Column("observations", sa.Text(), nullable=True),
        sa.Column("evidence_urls", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("target_due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("outcome", sa.String(20), nullable=False, server_default="PENDING"),
        sa.Column("is_complete", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_sop_run_complaint", "vs_diagnostic_sop_runs", ["complaint_id"])

    if create(
        "vs_oem_escalations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("escalation_no", sa.String(64), nullable=False),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("breakdown_request_id", sa.Integer(), sa.ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), sa.ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True),
        sa.Column("diagnosis_run_id", sa.Integer(), sa.ForeignKey("vs_diagnostic_sop_runs.id", ondelete="SET NULL"), nullable=True),
        sa.Column("oem_owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("oem_contact_name", sa.String(120), nullable=True),
        sa.Column("oem_contact_email", sa.String(200), nullable=True),
        sa.Column("investigation_evidence", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("preliminary_cause", sa.Text(), nullable=True),
        sa.Column("initial_rca_summary", sa.Text(), nullable=True),
        sa.Column("escalated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("same_day_due_date", sa.Date(), nullable=True),
        sa.Column("rca_submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("next_decision_note", sa.String(255), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="OPEN"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_oem_esc_no", "vs_oem_escalations", ["escalation_no"], unique=True)
        op.create_index("ix_vs_oem_esc_complaint", "vs_oem_escalations", ["complaint_id"])

    if create(
        "vs_warranty_assessments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), sa.ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True),
        sa.Column("affected_component_id", sa.Integer(), sa.ForeignKey("vs_vehicle_components.id", ondelete="SET NULL"), nullable=True),
        sa.Column("kit_id", sa.Integer(), sa.ForeignKey("vs_kits.id", ondelete="SET NULL"), nullable=True),
        sa.Column("bom_reference", sa.String(120), nullable=True),
        sa.Column("checklist_answers", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("decision", sa.String(30), nullable=False, server_default="PENDING"),
        sa.Column("decision_reason", sa.Text(), nullable=True),
        sa.Column("approver_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("pending_owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("pending_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("supporting_docs", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("oem_warranty_auth_requested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("oem_warranty_auth_status", sa.String(30), nullable=False, server_default="NOT_REQUIRED"),
        sa.Column("oem_warranty_auth_ref", sa.String(100), nullable=True),
        sa.Column("target_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_warranty_complaint", "vs_warranty_assessments", ["complaint_id"], unique=True)

    if create(
        "vs_service_estimates",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("estimate_no", sa.String(64), nullable=False),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("subtotal_parts", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("subtotal_labor", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("tax_amount", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("total_amount", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("consent_status", sa.String(30), nullable=False, server_default="DRAFT"),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("customer_decision_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("consent_evidence_url", sa.String(500), nullable=True),
        sa.Column("consent_remarks", sa.Text(), nullable=True),
        sa.Column("consent_token", sa.String(64), nullable=True),
        sa.Column("recorded_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_est_no", "vs_service_estimates", ["estimate_no"], unique=True)
        op.create_index("ix_vs_est_complaint", "vs_service_estimates", ["complaint_id"])
        op.create_index("ix_vs_est_token", "vs_service_estimates", ["consent_token"], unique=True)

    if create(
        "vs_service_estimate_lines",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("estimate_id", sa.Integer(), sa.ForeignKey("vs_service_estimates.id", ondelete="CASCADE"), nullable=False),
        sa.Column("line_type", sa.String(20), nullable=False, server_default="PART"),
        sa.Column("inv_item_id", sa.Integer(), sa.ForeignKey("inv_items.id", ondelete="SET NULL"), nullable=True),
        sa.Column("description", sa.String(255), nullable=False),
        sa.Column("qty", sa.Float(), nullable=False, server_default="1"),
        sa.Column("unit_price", sa.Numeric(14, 2), nullable=False, server_default="0"),
        sa.Column("tax_pct", sa.Numeric(5, 2), nullable=False, server_default="0"),
        sa.Column("line_total", sa.Numeric(14, 2), nullable=False, server_default="0"),
    ):
        op.create_index("ix_vs_est_line_est", "vs_service_estimate_lines", ["estimate_id"])

    if create(
        "vs_technical_approvals",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("approval_no", sa.String(64), nullable=False),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("change_category", sa.String(40), nullable=False),
        sa.Column("proposed_repair", sa.Text(), nullable=False),
        sa.Column("technical_reason", sa.Text(), nullable=False),
        sa.Column("supporting_rca_evidence", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("requested_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("approver_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("decision", sa.String(30), nullable=False, server_default="PENDING"),
        sa.Column("comments", sa.Text(), nullable=True),
        sa.Column("target_due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_tech_app_no", "vs_technical_approvals", ["approval_no"], unique=True)
        op.create_index("ix_vs_tech_app_complaint", "vs_technical_approvals", ["complaint_id"])

    if create(
        "vs_part_reservations",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("vehicle_id", sa.Integer(), sa.ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True),
        sa.Column("vin_chassis_no", sa.String(80), nullable=True),
        sa.Column("inv_item_id", sa.Integer(), sa.ForeignKey("inv_items.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("store_id", sa.Integer(), sa.ForeignKey("inv_stores.id", ondelete="SET NULL"), nullable=True),
        sa.Column("location_id", sa.Integer(), sa.ForeignKey("inv_locations.id", ondelete="SET NULL"), nullable=True),
        sa.Column("bin_id", sa.Integer(), sa.ForeignKey("inv_bins.id", ondelete="SET NULL"), nullable=True),
        sa.Column("qty_required", sa.Float(), nullable=False),
        sa.Column("qty_reserved", sa.Float(), nullable=False, server_default="0"),
        sa.Column("compatibility_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("inv_issue_id", sa.Integer(), sa.ForeignKey("inv_issues.id", ondelete="SET NULL"), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="SHORTAGE"),
        sa.Column("reserved_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_part_res_complaint", "vs_part_reservations", ["complaint_id"])
        op.create_index("ix_vs_part_res_vin", "vs_part_reservations", ["vin_chassis_no"])

    if create(
        "vs_part_sourcing_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sourcing_no", sa.String(64), nullable=False),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("reservation_id", sa.Integer(), sa.ForeignKey("vs_part_reservations.id", ondelete="SET NULL"), nullable=True),
        sa.Column("inv_item_id", sa.Integer(), sa.ForeignKey("inv_items.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("qty", sa.Float(), nullable=False),
        sa.Column("sourcing_type", sa.String(30), nullable=False, server_default="PURCHASE"),
        sa.Column("inv_purchase_request_id", sa.Integer(), sa.ForeignKey("inv_purchase_requests.id", ondelete="SET NULL"), nullable=True),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("expected_available_date", sa.Date(), nullable=True),
        sa.Column("customer_updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="OPEN"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_part_src_no", "vs_part_sourcing_requests", ["sourcing_no"], unique=True)
        op.create_index("ix_vs_part_src_complaint", "vs_part_sourcing_requests", ["complaint_id"])

    if create(
        "vs_part_dispatches",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("dispatch_no", sa.String(64), nullable=False),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sourcing_request_id", sa.Integer(), sa.ForeignKey("vs_part_sourcing_requests.id", ondelete="SET NULL"), nullable=True),
        sa.Column("source_type", sa.String(30), nullable=False, server_default="STORES"),
        sa.Column("carrier_name", sa.String(120), nullable=True),
        sa.Column("tracking_no", sa.String(120), nullable=True),
        sa.Column("part_available_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("target_min_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("target_max_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expected_delivery_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("qty_dispatched", sa.Float(), nullable=False),
        sa.Column("qty_received", sa.Float(), nullable=False, server_default="0"),
        sa.Column("revised_completion_eta", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="PENDING"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_part_disp_no", "vs_part_dispatches", ["dispatch_no"], unique=True)
        op.create_index("ix_vs_part_disp_complaint", "vs_part_dispatches", ["complaint_id"])

    if create(
        "vs_downtime_support_reviews",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("triggered_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("standby_vehicle_assessed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("charger_support_assessed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("goodwill_assessed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("support_details", sa.Text(), nullable=True),
        sa.Column("loaner_requested", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("loaner_status", sa.String(30), nullable=False, server_default="NONE"),
        sa.Column("loaner_approver_1_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("loaner_approved_1_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("loaner_approver_1_notes", sa.Text(), nullable=True),
        sa.Column("loaner_approver_2_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("loaner_approved_2_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("loaner_approver_2_notes", sa.Text(), nullable=True),
        sa.Column("next_customer_update_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="OPEN"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_downtime_complaint", "vs_downtime_support_reviews", ["complaint_id"], unique=True)

    if create(
        "vs_repair_executions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("technical_approval_id", sa.Integer(), sa.ForeignKey("vs_technical_approvals.id", ondelete="SET NULL"), nullable=True),
        sa.Column("technician_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("repair_type", sa.String(100), nullable=False),
        sa.Column("repair_sop_code", sa.String(80), nullable=True),
        sa.Column("repair_checklist_answers", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("parts_and_labor_used", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("serial_changes", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("bom_details", sa.Text(), nullable=True),
        sa.Column("software_version_before", sa.String(80), nullable=True),
        sa.Column("software_version_after", sa.String(80), nullable=True),
        sa.Column("test_results", sa.Text(), nullable=True),
        sa.Column("evidence_urls", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("outcome", sa.String(30), nullable=False, server_default="IN_PROGRESS"),
        sa.Column("block_reason", sa.Text(), nullable=True),
        sa.Column("block_owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("next_action", sa.String(255), nullable=True),
        sa.Column("revised_eta", sa.DateTime(timezone=True), nullable=True),
        sa.Column("target_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_repair_complaint", "vs_repair_executions", ["complaint_id"], unique=True)

    if create(
        "vs_pdir_checks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("pdir_checklist", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("pdir_passed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("safety_check_passed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("charging_check_passed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("functional_check_passed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("road_test_mode", sa.String(30), nullable=False, server_default="ROAD_TEST"),
        sa.Column("road_test_distance_km", sa.Float(), nullable=True),
        sa.Column("road_test_passed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("road_test_notes", sa.Text(), nullable=True),
        sa.Column("evidence_urls", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("work_manager_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("work_manager_signed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("work_manager_remarks", sa.Text(), nullable=True),
        sa.Column("interim_8d_required", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("interim_8d_ref", sa.String(100), nullable=True),
        sa.Column("interim_8d_approved_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("release_decision", sa.String(30), nullable=False, server_default="PENDING"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_pdir_complaint", "vs_pdir_checks", ["complaint_id"], unique=True)

    if create(
        "vs_delivery_handovers",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("repair_summary", sa.Text(), nullable=True),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("delivery_odometer_km", sa.Float(), nullable=True),
        sa.Column("delivery_soc_pct", sa.Float(), nullable=True),
        sa.Column("customer_comments", sa.Text(), nullable=True),
        sa.Column("customer_signature_data", sa.Text(), nullable=True),
        sa.Column("customer_acknowledged", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("customer_acknowledged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ack_token", sa.String(64), nullable=True),
        sa.Column("commercial_cleared", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("commercial_clearance_ref", sa.String(100), nullable=True),
        sa.Column("commercial_cleared_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("commercial_cleared_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("delivered_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_deliv_complaint", "vs_delivery_handovers", ["complaint_id"], unique=True)
        op.create_index("ix_vs_deliv_ack_token", "vs_delivery_handovers", ["ack_token"], unique=True)

    if create(
        "vs_failed_part_returns",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("return_no", sa.String(64), nullable=False),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("breakdown_request_id", sa.Integer(), sa.ForeignKey("vs_breakdown_requests.id", ondelete="SET NULL"), nullable=True),
        sa.Column("vehicle_id", sa.Integer(), sa.ForeignKey("vs_vehicles.id", ondelete="SET NULL"), nullable=True),
        sa.Column("vin_chassis_no", sa.String(80), nullable=True),
        sa.Column("dealer_branch_id", sa.Integer(), sa.ForeignKey("branches.id", ondelete="SET NULL"), nullable=True),
        sa.Column("inv_item_id", sa.Integer(), sa.ForeignKey("inv_items.id", ondelete="SET NULL"), nullable=True),
        sa.Column("part_name", sa.String(160), nullable=False),
        sa.Column("component_serial_no", sa.String(100), nullable=True),
        sa.Column("failure_remarks", sa.Text(), nullable=False),
        sa.Column("photos", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("rma_number", sa.String(100), nullable=True),
        sa.Column("carrier_name", sa.String(120), nullable=True),
        sa.Column("tracking_no", sa.String(120), nullable=True),
        sa.Column("due_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("shipped_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="OPEN"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_fpr_no", "vs_failed_part_returns", ["return_no"], unique=True)
        op.create_index("ix_vs_fpr_complaint", "vs_failed_part_returns", ["complaint_id"])
        op.create_index("ix_vs_fpr_vin", "vs_failed_part_returns", ["vin_chassis_no"])

    if create(
        "vs_oem_inspections",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("failed_part_return_id", sa.Integer(), sa.ForeignKey("vs_failed_part_returns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("inspector_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("inspector_name", sa.String(120), nullable=True),
        sa.Column("cause_category", sa.String(40), nullable=True),
        sa.Column("findings", sa.Text(), nullable=True),
        sa.Column("report_url", sa.String(500), nullable=True),
        sa.Column("due_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="PENDING"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_oem_insp_fpr", "vs_oem_inspections", ["failed_part_return_id"], unique=True)
        op.create_index("ix_vs_oem_insp_complaint", "vs_oem_inspections", ["complaint_id"])

    if create(
        "vs_rca_8d_actions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("action_no", sa.String(64), nullable=False),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("inspection_id", sa.Integer(), sa.ForeignKey("vs_oem_inspections.id", ondelete="SET NULL"), nullable=True),
        sa.Column("vehicle_component_id", sa.Integer(), sa.ForeignKey("vs_vehicle_components.id", ondelete="SET NULL"), nullable=True),
        sa.Column("supplier_id", sa.Integer(), sa.ForeignKey("inv_suppliers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("severity", sa.String(20), nullable=False, server_default="MEDIUM"),
        sa.Column("containment_action", sa.Text(), nullable=True),
        sa.Column("root_cause", sa.Text(), nullable=True),
        sa.Column("corrective_action", sa.Text(), nullable=True),
        sa.Column("preventive_action", sa.Text(), nullable=True),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("due_date", sa.DateTime(timezone=True), nullable=False),
        sa.Column("evidence_urls", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("approved_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="OPEN"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_rca8d_no", "vs_rca_8d_actions", ["action_no"], unique=True)
        op.create_index("ix_vs_rca8d_complaint", "vs_rca_8d_actions", ["complaint_id"])

    if create(
        "vs_supplier_npd_reviews",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("rca_action_id", sa.Integer(), sa.ForeignKey("vs_rca_8d_actions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("supplier_id", sa.Integer(), sa.ForeignKey("inv_suppliers.id", ondelete="SET NULL"), nullable=True),
        sa.Column("is_repeat_failure", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("npd_owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("quality_owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("fmea_updated", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("fmea_ref", sa.String(120), nullable=True),
        sa.Column("capa_closure_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="OPEN"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_sup_npd_rca", "vs_supplier_npd_reviews", ["rca_action_id"], unique=True)

    if create(
        "vs_customer_update_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=False),
        sa.Column("breakdown_request_id", sa.Integer(), sa.ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), nullable=True),
        sa.Column("channel", sa.String(30), nullable=False, server_default="PHONE"),
        sa.Column("update_text", sa.Text(), nullable=False),
        sa.Column("next_update_due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("logged_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_cust_upd_complaint", "vs_customer_update_logs", ["complaint_id"])

    if create(
        "vs_workflow_audit_logs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=True),
        sa.Column("breakdown_request_id", sa.Integer(), sa.ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), nullable=True),
        sa.Column("entity_type", sa.String(60), nullable=False),
        sa.Column("entity_id", sa.Integer(), nullable=True),
        sa.Column("action", sa.String(80), nullable=False),
        sa.Column("from_value", sa.String(120), nullable=True),
        sa.Column("to_value", sa.String(120), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("actor_name", sa.String(120), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    ):
        op.create_index("ix_vs_wf_audit_complaint", "vs_workflow_audit_logs", ["complaint_id"])
        op.create_index("ix_vs_wf_audit_created", "vs_workflow_audit_logs", ["created_at"])

    if create(
        "vs_workflow_sla_alerts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("complaint_id", sa.Integer(), sa.ForeignKey("vs_complaints.id", ondelete="CASCADE"), nullable=True),
        sa.Column("breakdown_request_id", sa.Integer(), sa.ForeignKey("vs_breakdown_requests.id", ondelete="CASCADE"), nullable=True),
        sa.Column("alert_key", sa.String(120), nullable=False),
        sa.Column("stage", sa.String(40), nullable=False),
        sa.Column("level", sa.String(30), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("triggered_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("acknowledged_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True),
    ):
        op.create_index("ix_vs_sla_alert_key", "vs_workflow_sla_alerts", ["alert_key"], unique=True)

    create(
        "vs_workflow_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("sla_calendar_mode", sa.String(30), nullable=False, server_default="CALENDAR"),
        sa.Column("working_hours_start", sa.String(10), nullable=False, server_default="09:00"),
        sa.Column("working_hours_end", sa.String(10), nullable=False, server_default="18:00"),
        sa.Column("working_days", sa.JSON(), nullable=False, server_default="[0,1,2,3,4,5]"),
        sa.Column("sla_pause_on_warranty_pending", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("sla_pause_on_customer_consent", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("sla_pause_on_parts_wait", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("center_fir_target_minutes", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("offsite_fir_target_minutes", sa.Integer(), nullable=False, server_default="120"),
        sa.Column("diagnosis_target_hours", sa.Integer(), nullable=False, server_default="4"),
        sa.Column("oem_rca_target_hours", sa.Integer(), nullable=False, server_default="24"),
        sa.Column("warranty_target_hours", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("ho_approval_target_hours", sa.Integer(), nullable=False, server_default="24"),
        sa.Column("dispatch_min_hours", sa.Integer(), nullable=False, server_default="24"),
        sa.Column("dispatch_max_hours", sa.Integer(), nullable=False, server_default="72"),
        sa.Column("downtime_review_hours", sa.Integer(), nullable=False, server_default="48"),
        sa.Column("loaner_eligibility_days", sa.Integer(), nullable=True),
        sa.Column("failed_part_return_days", sa.Integer(), nullable=False, server_default="7"),
        sa.Column("failed_part_return_day_type", sa.String(20), nullable=False, server_default="CALENDAR"),
        sa.Column("oem_inspection_working_days", sa.Integer(), nullable=False, server_default="7"),
        sa.Column("rca_minor_days", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("rca_medium_days", sa.Integer(), nullable=False, server_default="7"),
        sa.Column("rca_major_days", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("updated_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    pass
