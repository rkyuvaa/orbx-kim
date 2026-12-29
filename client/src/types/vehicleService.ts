export interface VSKitComponentType {
  id: number;
  kit_id: number;
  component_type: string;
  label: string;
  serial_number: string | null;
  is_required: boolean;
  created_at: string;
}

export interface VSKit {
  id: number;
  kit_number: string;
  kit_name: string;
  customer_name: string | null;
  customer_phone: string | null;
  vehicle_number: string | null;
  installed_on: string | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  component_types: VSKitComponentType[];
}

export interface VSKitCreate {
  kit_number: string;
  kit_name: string;
  customer_name?: string;
  customer_phone?: string;
  vehicle_number?: string;
  installed_on?: string;
  description?: string;
  component_types: {
    component_type: string;
    label: string;
    serial_number?: string;
    is_required: boolean;
  }[];
}

export interface VSKitUpdate {
  kit_number?: string;
  kit_name?: string;
  customer_name?: string;
  customer_phone?: string;
  vehicle_number?: string;
  installed_on?: string;
  description?: string;
  is_active?: boolean;
  component_types?: {
    component_type: string;
    label: string;
    serial_number?: string;
    is_required: boolean;
  }[];
}

export interface VSKitPdfParsePreview {
  kit_name: string;
  kit_number: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  vehicle_number?: string | null;
  installed_on?: string | null;
  components: {
    component_type: string;
    label: string;
    serial_number?: string;
    is_required: boolean;
  }[];
  total_raw: number;
  total_serialized: number;
  total_skipped: number;
}

export interface VSTechnicianAdvice {
  id: number;
  serial_number: string;
  issue_to_resolve: string;
  customer_voice?: string | null;
  technician_voice?: string | null;
  is_completed: boolean;
  completed_at?: string | null;
  created_at: string;
}

export interface VSIssueMatrixConfig {
  headers: string[];
  rows: string[][];
  row_ids: string[];
  source_filename: string;
  imported_at: string;
}

export interface VSComplaintIssueMatrixItem {
  id: number;
  complaint_id: number;
  issue_code: string;
  issue_row: string[];
  created_at: string;
}

export interface VSComponentHistory {
  id: number;
  vehicle_component_id: number;
  old_serial_number: string;
  new_serial_number: string;
  replaced_date: string;
  reason: string | null;
  replaced_by_id: number | null;
  replaced_by_name: string | null;
  complaint_id: number | null;
  item_id?: number | null;
  vehicle_id?: number | null;
  component_name?: string | null;
  work_order_no?: string | null;
  vehicle_number?: string | null;
  quantity?: number;
  created_at: string;
}

export interface VSReplacementItem {
  id: number;
  item_id: number | null;
  component_name: string;
  old_serial_number: string;
  new_serial_number: string;
  quantity: number;
  replaced_date: string;
  replaced_by_name: string | null;
  reason: string | null;
  complaint_id: number | null;
  work_order_no: string | null;
  vehicle_id: number | null;
  vehicle_number: string | null;
}

export interface VSReplacementWorkOrderGroup {
  group_key: string;
  complaint_id: number | null;
  work_order_no: string;
  vehicle_id: number | null;
  vehicle_number: string;
  replaced_date: string;
  components_changed_count: number;
  items: VSReplacementItem[];
}

export interface VSComponentFailureStat {
  item_id: number | null;
  component_name: string;
  replacement_count: number;
  total_quantity: number;
  affected_vehicles_count: number;
  work_orders: string[];
}

export interface VSVehicleFailureStat {
  vehicle_id: number | null;
  vehicle_number: string;
  replacement_count: number;
  work_order_count: number;
  top_component: string;
}

export interface VSComponentReplacementDashboard {
  work_orders: VSReplacementWorkOrderGroup[];
  flat_items: VSReplacementItem[];
  top_components: VSComponentFailureStat[];
  repeat_vehicles: VSVehicleFailureStat[];
  total_replacements: number;
  unique_components_count: number;
  affected_vehicles_count: number;
}

export interface VSVehicleComponent {
  id: number;
  vehicle_id: number;
  component_type_id: number | null;
  component_type: string;
  component_label: string;
  serial_number: string;
  installed_date: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  history: VSComponentHistory[];
}

export interface VSVehicle {
  id: number;
  vehicle_number: string;
  chassis_number: string | null;
  kit_id: number | null;
  kit_number: string | null;
  kit_name: string | null;
  retrofit_date: string | null;
  owner_name: string;
  owner_phone: string;
  owner_address: string | null;
  warranty_expiry: string | null;
  last_service_date: string | null;
  total_mileage_km: number;
  qr_token: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  components: VSVehicleComponent[];
  open_complaints_count: number;
}

export interface VSVehicleCreate {
  vehicle_number: string;
  chassis_number?: string;
  kit_id?: number;
  retrofit_date?: string;
  owner_name: string;
  owner_phone: string;
  owner_address?: string;
  warranty_expiry?: string;
  total_mileage_km?: number;
  components: {
    component_type_id?: number;
    component_type: string;
    component_label: string;
    serial_number: string;
    installed_date?: string;
  }[];
}

export interface VSVehicleUpdate {
  chassis_number?: string;
  owner_name?: string;
  owner_phone?: string;
  owner_address?: string;
  warranty_expiry?: string;
  last_service_date?: string;
  total_mileage_km?: number;
  is_active?: boolean;
}

export interface VSComponentReplaceRequest {
  new_serial_number: string;
  replaced_date: string;
  reason?: string;
  complaint_id?: number;
}

export interface VSComplaintNote {
  id: number;
  complaint_id: number;
  author_id: number | null;
  author_name: string;
  note: string;
  is_status_change: boolean;
  created_at: string;
}

export interface VSServiceCost {
  id: number;
  complaint_id: number | null;
  maintenance_id: number | null;
  item_name: string;
  quantity: number;
  unit_price: number;
  tax_pct?: number;
  total_price: number;
  created_at: string;
}

export interface VSServiceCostUpdate {
  item_name?: string;
  quantity?: number;
  unit_price?: number;
  tax_pct?: number;
}

export interface VSServiceCatalogItem {
  id: number;
  name: string;
  rate: number;
  tax_pct: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface VSServiceCatalogCreate {
  name: string;
  rate: number;
  tax_pct: number;
  is_active?: boolean;
}

export interface VSServiceCatalogUpdate {
  name?: string;
  rate?: number;
  tax_pct?: number;
  is_active?: boolean;
}

export interface VSCustomerFeedback {
  id: number;
  complaint_id: number;
  rating: number;
  comment: string | null;
  created_at: string;
}

export interface VSComplaint {
  id: number;
  complaint_no: string;
  invoice_no?: string | null;
  vehicle_id: number;
  vehicle_number: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  affected_component_id: number | null;
  affected_component_label: string | null;
  affected_component_serial: string | null;
  reported_by: string;
  reported_phone: string;
  reporter_address: string | null;
  source: string | null;
  category: string;
  severity: string;
  description: string;
  gps_latitude: number | null;
  gps_longitude: number | null;
  gps_address: string | null;
  registered_via: string;
  status: string;
  assigned_to_id: number | null;
  assigned_to_name: string | null;
  job_work_assigned_to_id: number | null;
  job_work_assigned_to_name: string | null;
  acknowledged_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  resolution_summary: string | null;
  created_at: string;
  updated_at: string;
  notes: VSComplaintNote[];
  feedback: VSCustomerFeedback | null;
  costs: VSServiceCost[];
}

export interface VSComplaintCreate {
  vehicle_id?: number;
  kit_id?: number;
  vehicle_number?: string;
  affected_component_id?: number;
  reported_by: string;
  reported_phone: string;
  reporter_address?: string;
  source: string;
  category: string;
  severity: string;
  service_location?: string | null;
  service_type?: string | null;
  odometer_reading?: number | null;
  est_delivery_date?: string | null;
  description: string;
  gps_latitude?: number;
  gps_longitude?: number;
  gps_address?: string;
  assigned_to_id?: number;
  job_work_assigned_to_id?: number;
}

export interface VSPublicComplaintCreate {
  vehicle_number?: string;
  affected_component_id?: number;
  reported_by: string;
  reported_phone: string;
  reporter_address?: string;
  source?: string;
  category: string;
  severity: string;
  service_location?: string | null;
  service_type?: string | null;
  odometer_reading?: number | null;
  est_delivery_date?: string | null;
  description: string;
  gps_latitude?: number;
  gps_longitude?: number;
  gps_address?: string;
}

export interface VSUniversalComplaintCreate {
  vehicle_number: string;
  reported_by: string;
  reported_phone: string;
  reporter_address?: string;
  source?: string;
  category: string;
  severity: string;
  service_location?: string | null;
  service_type?: string | null;
  odometer_reading?: number | null;
  est_delivery_date?: string | null;
  description: string;
  affected_component_id?: number;
  gps_latitude?: number;
  gps_longitude?: number;
  gps_address?: string;
}

export interface VSComplaintUpdate {
  status?: string;
  severity?: string;
  assigned_to_id?: number;
  job_work_assigned_to_id?: number | null;
  source?: string;
  category?: string;
  description?: string;
  affected_component_id?: number;
  resolution_summary?: string;
  
  // New service workflow fields
  est_delivery_date?: string | null;
  initial_checklist_url?: string | null;
  can_data_collected?: boolean;
  master_checklist_url?: string | null;
  complaints_8d_url?: string | null;
  technician_remarks?: string | null;
  vehicle_images?: string | null;
  odometer_reading?: number | null;
  timer_started_at?: string | null;
  timer_ended_at?: string | null;
  service_hours?: number | null;
  service_type?: ServiceType;
  service_location?: string | null;
  reopen?: boolean;
}

export interface VSComplaintCloseRequest {
  resolution_summary?: string;
  rating?: number;
  feedback_comment?: string;
  bypass_otp?: boolean;
  bypass_reason?: string;
}

export interface VSMaintenanceSchedule {
  id: number;
  vehicle_id: number;
  vehicle_number: string | null;
  title: string;
  service_type: string;
  scheduled_date: string;
  completed_date: string | null;
  status: string;
  notes: string | null;
  technician_id: number | null;
  technician_name: string | null;
  cost: number;
  created_at: string;
  updated_at: string;
}

export interface VSMaintenanceCreate {
  vehicle_id: number;
  title: string;
  service_type: string;
  scheduled_date: string;
  notes?: string;
  technician_id?: number;
  cost?: number;
}

export interface VSMaintenanceUpdate {
  status?: string;
  completed_date?: string;
  notes?: string;
  cost?: number;
  technician_id?: number;
}

export interface VSDashboardKPIs {
  total_vehicles: number;
  open_complaints: number;
  critical_alerts: number;
  pending_maintenance: number;
  resolved_this_month: number;
  avg_resolution_hours: number;
}

export interface VSCategoryCount {
  category: string;
  count: number;
}

export interface VSSeverityCount {
  severity: string;
  count: number;
}

export interface VSStatusCount {
  status: string;
  count: number;
}

export interface VSAnomalyAlert {
  vehicle_id: number;
  vehicle_number: string;
  category: string;
  complaints_count: number;
  message: string;
}

export interface VSDashboardData {
  kpis: VSDashboardKPIs;
  by_category: VSCategoryCount[];
  by_severity: VSSeverityCount[];
  by_status: VSStatusCount[];
  recent_complaints: VSComplaint[];
  anomalies: VSAnomalyAlert[];
}

export interface VSPublicVehicleInfo {
  vehicle_id: number;
  vehicle_number: string;
  owner_name: string;
  owner_phone: string;
  kit_number: string | null;
  kit_name: string | null;
  warranty_expiry: string | null;
  components: VSVehicleComponent[];
}

// Custom Fields for Vehicle Service
export interface VSCustomFieldTab {
  id: number;
  name: string;
  code: string;
  description: string | null;
  icon: string | null;
  display_order: number;
  is_active: boolean;
  department_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface VSCustomFieldTabCreate {
  name: string;
  code: string;
  description?: string;
  icon?: string;
  display_order?: number;
  department_id?: string;
}

export interface VSCustomFieldTabUpdate {
  name?: string;
  description?: string;
  icon?: string;
  display_order?: number;
  is_active?: boolean;
  department_id?: string;
}

export interface VSCustomFieldDefinition {
  id: number;
  tab_id: number;
  key: string;
  label: string;
  field_type: string; // text, number, date, timer, user, file, dropdown
  is_required: boolean;
  is_visible: boolean;
  is_readonly: boolean;
  display_order: number;
  department_id: string | null;
  placeholder: string | null;
  help_text: string | null;
  default_value: string | null;
  options: { label: string; value: string; default?: boolean }[] | null;
  file_config: { allowed_extensions?: string[]; max_size_mb?: number } | null;
  user_config: { filter_by_department?: boolean; department_field?: string } | null;
  required_by_status: Record<string, boolean> | null;
  created_at: string;
  updated_at: string;
}

export interface VSCustomFieldDefinitionCreate {
  tab_id: number;
  key: string;
  label: string;
  field_type?: string;
  is_required?: boolean;
  is_visible?: boolean;
  is_readonly?: boolean;
  display_order?: number;
  department_id?: string;
  placeholder?: string;
  help_text?: string;
  default_value?: string;
  options?: { label: string; value: string; default?: boolean }[];
  file_config?: { allowed_extensions?: string[]; max_size_mb?: number };
  user_config?: { filter_by_department?: boolean; department_field?: string };
  required_by_status?: Record<string, boolean>;
}

export interface VSCustomFieldDefinitionUpdate {
  key?: string;
  label?: string;
  field_type?: string;
  is_required?: boolean;
  is_visible?: boolean;
  is_readonly?: boolean;
  display_order?: number;
  department_id?: string;
  placeholder?: string;
  help_text?: string;
  default_value?: string;
  options?: { label: string; value: string; default?: boolean }[];
  file_config?: { allowed_extensions?: string[]; max_size_mb?: number };
  user_config?: { filter_by_department?: boolean; department_field?: string };
  required_by_status?: Record<string, boolean>;
}

export interface VSComplaintCustomFieldValue {
  id: number;
  complaint_id: number;
  field_id: number;
  value: string | null;
  file_metadata: {
    filename: string;
    original_name: string;
    size: number;
    mime_type: string | null;
    url: string;
    preview_url: string | null;
    uploaded_at: string;
  } | null;
  field?: VSCustomFieldDefinition;
  created_at: string;
  updated_at: string;
}

export interface VSComplaintCustomFieldValueCreate {
  field_id: number;
  value?: string;
  file_metadata?: {
    filename: string;
    original_name: string;
    size: number;
    mime_type: string | null;
    url: string;
    preview_url: string | null;
    uploaded_at: string;
  };
}

export interface VSComplaintCustomFieldValueBulkSave {
  values: VSComplaintCustomFieldValueCreate[];
}

// OTP Types for Vehicle Service Complaints
export interface VSSendOTPRequest {
}

export interface VSSendOTPResponse {
  success: boolean;
  message: string;
  expires_at: string;
}

export interface VSVerifyOTPRequest {
  otp_code: string;
}

export interface VSVerifyOTPResponse {
  success: boolean;
  message: string;
}

// Service Type enum
export type ServiceType = string;

export interface VSComplaint {
  id: number;
  complaint_no: string;
  invoice_no?: string | null;
  vehicle_id: number;
  vehicle_number: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  affected_component_id: number | null;
  affected_component_label: string | null;
  affected_component_serial: string | null;
  reported_by: string;
  reported_phone: string;
  reporter_address: string | null;
  source: string | null;
  category: string;
  severity: string;
  description: string;
  gps_latitude: number | null;
  gps_longitude: number | null;
  gps_address: string | null;
  registered_via: string;
  status: string;
  assigned_to_id: number | null;
  assigned_to_name: string | null;
  job_work_assigned_to_id: number | null;
  job_work_assigned_to_name: string | null;
  acknowledged_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  resolution_summary: string | null;

  // New service workflow fields
  est_delivery_date: string | null;
  initial_checklist_url: string | null;
  can_data_collected: boolean;
  can_data_url?: string | null;
  iot_data_url?: string | null;
  master_checklist_url: string | null;
  complaints_8d_url: string | null;
  technician_remarks: string | null;
  vehicle_images: string | null;  // JSON array of image URLs
  odometer_reading: number | null;
  timer_started_at: string | null;
  timer_ended_at: string | null;
  service_hours: number | null;
  service_type: ServiceType;
  service_location?: string | null;
  pdi_motor_condition: string | null;
  pdi_charger: string | null;
  complaints_total?: number;
  complaints_completed?: number;
  complaints_completion_pct?: number;
  
  created_at: string;
  updated_at: string;
  notes: VSComplaintNote[];
  feedback: VSCustomerFeedback | null;
  costs: VSServiceCost[];
  custom_field_values: VSComplaintCustomFieldValue[];
}
