export type BreakdownChannel = 'DEALER' | 'RSA' | 'CALL_CENTER' | 'QR';
export type BreakdownPriority = 'P1' | 'P2' | 'OTHER';
export type ServiceMode = 'CENTER' | 'OFFSITE';

export type WorkflowStage =
  | 'BREAKDOWN_RECEIVED'
  | 'FIR_AND_JOB_CARD'
  | 'SOP_DIAGNOSIS'
  | 'OEM_ESCALATION'
  | 'WARRANTY_DECISION'
  | 'WARRANTY_PENDING'
  | 'CUSTOMER_CONSENT'
  | 'HO_TECHNICAL_APPROVAL'
  | 'PARTS_CHECK_RESERVATION'
  | 'PARTS_DISPATCH_RECEIPT'
  | 'REPAIR_IN_PROGRESS'
  | 'PDIR_SAFETY_CHECK'
  | 'READY_FOR_DELIVERY'
  | 'JOB_CARD_CLOSED';

export interface VSBreakdownRequest {
  id: number;
  request_no: string;
  report_channel: BreakdownChannel;
  priority: BreakdownPriority;
  customer_application_id?: number | null;
  service_center_id?: number | null;
  service_center_name?: string | null;
  vehicle_id?: number | null;
  kit_id?: number | null;
  complaint_id?: number | null;
  complaint_no?: string | null;
  assigned_advisor_id?: number | null;
  assigned_advisor_name?: string | null;
  current_owner_id?: number | null;
  current_owner_name?: string | null;
  customer_name: string;
  customer_phone: string;
  reported_by_name: string;
  reported_by_phone: string;
  vin_chassis_no?: string | null;
  vehicle_reg_no?: string | null;
  retrofit_kit_no?: string | null;
  battery_serial_no?: string | null;
  motor_serial_no?: string | null;
  breakdown_at: string;
  breakdown_location: string;
  gps_latitude?: number | null;
  gps_longitude?: number | null;
  odometer_km?: number | null;
  battery_soc_pct?: number | null;
  voc_description: string;
  evidence_urls: string[];
  response_timer_started_at: string;
  downtime_started_at: string;
  workflow_stage: WorkflowStage;
  next_action?: string | null;
  next_action_due_at?: string | null;
  sla_paused: boolean;
  is_closed: boolean;
  closed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VSBreakdownRequestCreate {
  report_channel: BreakdownChannel;
  priority: BreakdownPriority;
  customer_application_id?: number;
  service_center_id?: number;
  vehicle_id?: number;
  kit_id?: number;
  assigned_advisor_id?: number;
  customer_name: string;
  customer_phone: string;
  reported_by_name: string;
  reported_by_phone: string;
  vin_chassis_no?: string;
  vehicle_reg_no?: string;
  retrofit_kit_no?: string;
  battery_serial_no?: string;
  motor_serial_no?: string;
  breakdown_at?: string;
  breakdown_location: string;
  gps_latitude?: number;
  gps_longitude?: number;
  odometer_km?: number;
  battery_soc_pct?: number;
  voc_description: string;
  evidence_urls?: string[];
}

export interface VSJobCardFIR {
  id: number;
  complaint_id: number;
  breakdown_request_id: number;
  technician_id?: number | null;
  technician_name?: string | null;
  service_mode: ServiceMode;
  initial_observations: string;
  odometer_km?: number | null;
  battery_soc_pct?: number | null;
  fault_codes: string[];
  evidence_urls: string[];
  target_due_at: string;
  completed_at?: string | null;
  sla_status: string;
  created_at: string;
  updated_at: string;
}

export interface VSSOPChecklistItem {
  key: string;
  label: string;
  required: boolean;
  evidence_required: boolean;
}

export interface VSDiagnosticSOPTemplate {
  id: number;
  code: string;
  name: string;
  priority_scope: 'P1' | 'P2' | 'ALL';
  version: string;
  checklist_schema: VSSOPChecklistItem[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface VSDiagnosticSOPRun {
  id: number;
  complaint_id: number;
  template_id?: number | null;
  sop_code: string;
  sop_version: string;
  technician_id?: number | null;
  technician_name?: string | null;
  checklist_answers: Record<string, any>;
  test_results?: string | null;
  observations?: string | null;
  evidence_urls: string[];
  target_due_at: string;
  completed_at?: string | null;
  outcome: 'PENDING' | 'RESOLVED' | 'UNRESOLVED';
  is_complete: boolean;
  created_at: string;
  updated_at: string;
}

export interface VSOEMEscalation {
  id: number;
  escalation_no: string;
  complaint_id: number;
  breakdown_request_id: number;
  vehicle_id?: number | null;
  diagnosis_run_id?: number | null;
  oem_owner_id?: number | null;
  oem_owner_name?: string | null;
  oem_contact_name?: string | null;
  oem_contact_email?: string | null;
  investigation_evidence: string[];
  preliminary_cause?: string | null;
  initial_rca_summary?: string | null;
  escalated_at: string;
  due_at: string;
  same_day_due_date?: string | null;
  rca_submitted_at?: string | null;
  next_decision_note?: string | null;
  status: 'OPEN' | 'IN_REVIEW' | 'RCA_RECEIVED' | 'CLOSED';
  created_at: string;
  updated_at: string;
}

export interface VSWarrantyAssessment {
  id: number;
  complaint_id: number;
  vehicle_id?: number | null;
  affected_component_id?: number | null;
  kit_id?: number | null;
  bom_reference?: string | null;
  checklist_answers: Record<string, any>;
  decision: 'PENDING' | 'ELIGIBLE' | 'NOT_ELIGIBLE';
  decision_reason?: string | null;
  approver_id?: number | null;
  approver_name?: string | null;
  decided_at?: string | null;
  pending_owner_id?: number | null;
  pending_owner_name?: string | null;
  pending_due_at?: string | null;
  supporting_docs: string[];
  oem_warranty_auth_requested_at?: string | null;
  oem_warranty_auth_status: 'NOT_REQUIRED' | 'REQUESTED' | 'APPROVED' | 'REJECTED';
  oem_warranty_auth_ref?: string | null;
  target_due_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VSEstimateLine {
  id?: number;
  line_type: 'PART' | 'LABOR';
  inv_item_id?: number | null;
  description: string;
  qty: number;
  unit_price: number;
  tax_pct: number;
  line_total?: number;
}

export interface VSServiceEstimate {
  id: number;
  estimate_no: string;
  complaint_id: number;
  subtotal_parts: number;
  subtotal_labor: number;
  tax_amount: number;
  total_amount: number;
  consent_status: 'DRAFT' | 'SENT' | 'APPROVED' | 'REJECTED';
  sent_at?: string | null;
  customer_decision_at?: string | null;
  consent_evidence_url?: string | null;
  consent_remarks?: string | null;
  consent_token?: string | null;
  lines: VSEstimateLine[];
  created_at: string;
  updated_at: string;
}

export interface VSTechnicalApproval {
  id: number;
  approval_no: string;
  complaint_id: number;
  change_category: 'CHILD_PART' | 'SOFTWARE_UPDATE' | 'ASSEMBLY_REPLACEMENT';
  proposed_repair: string;
  technical_reason: string;
  supporting_rca_evidence: string[];
  requested_by_id?: number | null;
  requested_by_name?: string | null;
  approver_id?: number | null;
  approver_name?: string | null;
  decision: 'PENDING' | 'APPROVED' | 'REJECTED';
  comments?: string | null;
  target_due_at: string;
  decided_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VSPartReservation {
  id: number;
  complaint_id: number;
  vehicle_id?: number | null;
  vin_chassis_no?: string | null;
  inv_item_id: number;
  item_sku?: string | null;
  item_name?: string | null;
  store_id?: number | null;
  store_name?: string | null;
  location_id?: number | null;
  bin_id?: number | null;
  qty_required: number;
  qty_reserved: number;
  compatibility_verified: boolean;
  inv_issue_id?: number | null;
  status: 'RESERVED' | 'SHORTAGE' | 'ISSUED' | 'RELEASED';
  created_at: string;
  updated_at: string;
}

export interface VSPartSourcingRequest {
  id: number;
  sourcing_no: string;
  complaint_id: number;
  reservation_id?: number | null;
  inv_item_id: number;
  item_sku?: string | null;
  item_name?: string | null;
  qty: number;
  sourcing_type: 'PURCHASE' | 'PRODUCTION' | 'TRANSFER';
  inv_purchase_request_id?: number | null;
  owner_id?: number | null;
  owner_name?: string | null;
  expected_available_date?: string | null;
  customer_updated_at?: string | null;
  status: 'OPEN' | 'IN_PROGRESS' | 'AVAILABLE' | 'CANCELLED';
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VSPartDispatch {
  id: number;
  dispatch_no: string;
  complaint_id: number;
  sourcing_request_id?: number | null;
  source_type: 'PRODUCTION' | 'SOURCING' | 'STORES';
  carrier_name?: string | null;
  tracking_no?: string | null;
  part_available_at: string;
  target_min_at: string;
  target_max_at: string;
  dispatched_at?: string | null;
  expected_delivery_at?: string | null;
  received_at?: string | null;
  qty_dispatched: number;
  qty_received: number;
  revised_completion_eta?: string | null;
  status: 'PENDING' | 'DISPATCHED' | 'DELAYED' | 'RECEIVED';
  created_at: string;
  updated_at: string;
}

export interface VSDowntimeSupportReview {
  id: number;
  complaint_id: number;
  triggered_at: string;
  standby_vehicle_assessed: boolean;
  charger_support_assessed: boolean;
  goodwill_assessed: boolean;
  support_details?: string | null;
  loaner_requested: boolean;
  loaner_status: 'NONE' | 'PENDING_JOINT' | 'APPROVED' | 'REJECTED';
  loaner_approver_1_id?: number | null;
  loaner_approver_1_name?: string | null;
  loaner_approved_1_at?: string | null;
  loaner_approver_1_notes?: string | null;
  loaner_approver_2_id?: number | null;
  loaner_approver_2_name?: string | null;
  loaner_approved_2_at?: string | null;
  loaner_approver_2_notes?: string | null;
  next_customer_update_due_at?: string | null;
  status: 'OPEN' | 'ACTIVE' | 'CLOSED';
  created_at: string;
  updated_at: string;
}

export interface VSRepairExecution {
  id: number;
  complaint_id: number;
  technical_approval_id?: number | null;
  technician_id?: number | null;
  technician_name?: string | null;
  repair_type: string;
  repair_sop_code?: string | null;
  repair_checklist_answers: Record<string, any>;
  parts_and_labor_used: Record<string, any>[];
  serial_changes: Record<string, any>[];
  bom_details?: string | null;
  software_version_before?: string | null;
  software_version_after?: string | null;
  test_results?: string | null;
  evidence_urls: string[];
  outcome: 'IN_PROGRESS' | 'COMPLETED' | 'BLOCKED';
  block_reason?: string | null;
  block_owner_id?: number | null;
  block_owner_name?: string | null;
  next_action?: string | null;
  revised_eta?: string | null;
  target_due_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VSPDIRCheck {
  id: number;
  complaint_id: number;
  pdir_checklist: Record<string, any>;
  pdir_passed: boolean;
  safety_check_passed: boolean;
  charging_check_passed: boolean;
  functional_check_passed: boolean;
  road_test_mode: 'ROAD_TEST' | 'ROADSIDE_ALTERNATIVE';
  road_test_distance_km?: number | null;
  road_test_passed: boolean;
  road_test_notes?: string | null;
  evidence_urls: string[];
  work_manager_id?: number | null;
  work_manager_name?: string | null;
  work_manager_signed_at?: string | null;
  work_manager_remarks?: string | null;
  interim_8d_required: boolean;
  interim_8d_ref?: string | null;
  interim_8d_approved_by_id?: number | null;
  release_decision: 'PENDING' | 'RELEASED' | 'HOLD';
  created_at: string;
  updated_at: string;
}

export interface VSDeliveryHandover {
  id: number;
  complaint_id: number;
  repair_summary?: string | null;
  delivered_at?: string | null;
  delivery_odometer_km?: number | null;
  delivery_soc_pct?: number | null;
  customer_comments?: string | null;
  customer_signature_data?: string | null;
  customer_acknowledged: boolean;
  customer_acknowledged_at?: string | null;
  ack_token?: string | null;
  commercial_cleared: boolean;
  commercial_clearance_ref?: string | null;
  commercial_cleared_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VSOEMInspection {
  id: number;
  failed_part_return_id: number;
  complaint_id: number;
  inspector_id?: number | null;
  inspector_name?: string | null;
  cause_category?: 'MANUFACTURING' | 'SUPPLIER' | 'INSTALLATION' | 'REPEAT_FAILURE' | 'OTHER' | null;
  findings?: string | null;
  report_url?: string | null;
  due_date: string;
  completed_at?: string | null;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
  created_at: string;
  updated_at: string;
}

export interface VSFailedPartReturn {
  id: number;
  return_no: string;
  complaint_id: number;
  breakdown_request_id?: number | null;
  vehicle_id?: number | null;
  vin_chassis_no?: string | null;
  dealer_branch_id?: number | null;
  dealer_branch_name?: string | null;
  inv_item_id?: number | null;
  part_name: string;
  component_serial_no?: string | null;
  failure_remarks: string;
  photos: string[];
  rma_number?: string | null;
  carrier_name?: string | null;
  tracking_no?: string | null;
  due_date: string;
  shipped_at?: string | null;
  received_at?: string | null;
  status: 'OPEN' | 'RMA_ISSUED' | 'SHIPPED' | 'RECEIVED' | 'INSPECTED' | 'CLOSED';
  inspection?: VSOEMInspection | null;
  created_at: string;
  updated_at: string;
}

export interface VSSupplierNPDReview {
  id: number;
  rca_action_id: number;
  supplier_id?: number | null;
  is_repeat_failure: boolean;
  npd_owner_id?: number | null;
  npd_owner_name?: string | null;
  quality_owner_id?: number | null;
  quality_owner_name?: string | null;
  fmea_updated: boolean;
  fmea_ref?: string | null;
  capa_closure_verified: boolean;
  notes?: string | null;
  closed_at?: string | null;
  status: 'OPEN' | 'IN_REVIEW' | 'FMEA_UPDATED' | 'CLOSED';
  created_at: string;
  updated_at: string;
}

export interface VSRCA8DAction {
  id: number;
  action_no: string;
  complaint_id: number;
  inspection_id?: number | null;
  vehicle_component_id?: number | null;
  supplier_id?: number | null;
  supplier_name?: string | null;
  severity: 'MINOR' | 'MEDIUM' | 'MAJOR';
  containment_action?: string | null;
  root_cause?: string | null;
  corrective_action?: string | null;
  preventive_action?: string | null;
  owner_id?: number | null;
  owner_name?: string | null;
  due_date: string;
  evidence_urls: string[];
  approved_by_id?: number | null;
  approved_by_name?: string | null;
  approved_at?: string | null;
  closed_at?: string | null;
  status: 'OPEN' | 'CONTAINMENT' | 'CAPA_IN_PROGRESS' | 'PENDING_APPROVAL' | 'CLOSED';
  supplier_npd_review?: VSSupplierNPDReview | null;
  created_at: string;
  updated_at: string;
}

export interface VSCustomerUpdate {
  id: number;
  complaint_id: number;
  breakdown_request_id?: number | null;
  channel: 'PHONE' | 'EMAIL' | 'IN_PERSON' | 'PORTAL';
  update_text: string;
  next_update_due_at?: string | null;
  logged_by_id?: number | null;
  logged_by_name?: string | null;
  created_at: string;
}

export interface VSWorkflowAuditLog {
  id: number;
  complaint_id?: number | null;
  breakdown_request_id?: number | null;
  entity_type: string;
  entity_id?: number | null;
  action: string;
  from_value?: string | null;
  to_value?: string | null;
  notes?: string | null;
  actor_id?: number | null;
  actor_name: string;
  created_at: string;
}

export interface VSWorkflowSLAAlert {
  id: number;
  complaint_id?: number | null;
  breakdown_request_id?: number | null;
  alert_key: string;
  stage: string;
  level: string;
  message: string;
  triggered_at: string;
  acknowledged_by_id?: number | null;
  acknowledged_at?: string | null;
}

export interface VSWorkflowSettings {
  id: number;
  sla_calendar_mode: 'CALENDAR' | 'BUSINESS_HOURS';
  working_hours_start: string;
  working_hours_end: string;
  working_days: number[];
  sla_pause_on_warranty_pending: boolean;
  sla_pause_on_customer_consent: boolean;
  sla_pause_on_parts_wait: boolean;
  center_fir_target_minutes: number;
  offsite_fir_target_minutes: number;
  diagnosis_target_hours: number;
  oem_rca_target_hours: number;
  warranty_target_hours: number;
  ho_approval_target_hours: number;
  dispatch_min_hours: number;
  dispatch_max_hours: number;
  downtime_review_hours: number;
  loaner_eligibility_days?: number | null;
  failed_part_return_days: number;
  failed_part_return_day_type: 'CALENDAR' | 'WORKING';
  oem_inspection_working_days: number;
  rca_minor_days: number;
  rca_medium_days: number;
  rca_major_days: number;
  updated_at: string;
}

export interface VSWorkflowCase {
  complaint_id: number;
  complaint_no: string;
  job_card_status: string;
  breakdown_request: VSBreakdownRequest;
  fir?: VSJobCardFIR | null;
  diagnosis_runs: VSDiagnosticSOPRun[];
  oem_escalations: VSOEMEscalation[];
  warranty_assessment?: VSWarrantyAssessment | null;
  estimates: VSServiceEstimate[];
  technical_approvals: VSTechnicalApproval[];
  part_reservations: VSPartReservation[];
  sourcing_requests: VSPartSourcingRequest[];
  part_dispatches: VSPartDispatch[];
  downtime_review?: VSDowntimeSupportReview | null;
  repair_execution?: VSRepairExecution | null;
  pdir_check?: VSPDIRCheck | null;
  delivery_handover?: VSDeliveryHandover | null;
  failed_part_returns: VSFailedPartReturn[];
  rca_8d_actions: VSRCA8DAction[];
  customer_updates: VSCustomerUpdate[];
  audit_logs: VSWorkflowAuditLog[];
  sla_alerts: VSWorkflowSLAAlert[];
  downtime_hours: number;
  is_over_48h: boolean;
}

export interface VSControlTowerItem {
  breakdown_request_id: number;
  request_no: string;
  complaint_id?: number | null;
  complaint_no?: string | null;
  job_card_status?: string | null;
  priority: string;
  report_channel: string;
  customer_name: string;
  vehicle_reg_no?: string | null;
  vin_chassis_no?: string | null;
  retrofit_kit_no?: string | null;
  battery_serial_no?: string | null;
  motor_serial_no?: string | null;
  workflow_stage: WorkflowStage;
  current_owner_name?: string | null;
  next_action?: string | null;
  next_action_due_at?: string | null;
  sla_status: string;
  warranty_decision?: string | null;
  consent_status?: string | null;
  ho_approval_decision?: string | null;
  part_availability?: string | null;
  part_eta?: string | null;
  downtime_hours: number;
  is_over_48h: boolean;
  is_repeat_complaint: boolean;
  latest_customer_update?: string | null;
  latest_customer_update_at?: string | null;
  open_oem_count: number;
  open_return_count: number;
  open_rca_count: number;
  overdue_rca_count: number;
  is_closed: boolean;
}

export interface VSControlTowerResponse {
  summary: {
    total_cases: number;
    sla_breaches: number;
    downtime_over_48h: number;
    repeat_complaints: number;
    overdue_rca_8d: number;
    open_quality_actions: number;
  };
  recurring_components: {
    component_label: string;
    component_type: string;
    count: number;
  }[];
  items: VSControlTowerItem[];
}
