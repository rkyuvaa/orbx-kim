from datetime import date, datetime
from typing import Any, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


# ============================================================================
# Kit & Component Types
# ============================================================================

class VSKitComponentTypeCreate(BaseModel):
    component_type: str = Field(..., max_length=50)
    label: str = Field(..., max_length=120)
    serial_number: Optional[str] = Field(None, max_length=100)
    is_required: bool = True


class VSKitComponentTypeOut(BaseModel):
    id: int
    kit_id: int
    component_type: str
    label: str
    serial_number: Optional[str] = None
    is_required: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSKitCreate(BaseModel):
    kit_number: str = Field(..., max_length=80)
    kit_name: str = Field(..., max_length=120)
    customer_name: Optional[str] = Field(None, max_length=120)
    customer_phone: Optional[str] = Field(None, max_length=20)
    vehicle_number: Optional[str] = Field(None, max_length=40)
    installed_on: Optional[date] = None
    description: Optional[str] = None
    component_types: List[VSKitComponentTypeCreate] = []


class VSKitUpdate(BaseModel):
    kit_number: Optional[str] = Field(None, max_length=80)
    kit_name: Optional[str] = Field(None, max_length=120)
    customer_name: Optional[str] = Field(None, max_length=120)
    customer_phone: Optional[str] = Field(None, max_length=20)
    vehicle_number: Optional[str] = Field(None, max_length=40)
    installed_on: Optional[date] = None
    description: Optional[str] = None
    is_active: Optional[bool] = None
    component_types: Optional[List[VSKitComponentTypeCreate]] = None


class VSKitOut(BaseModel):
    id: int
    kit_number: str
    kit_name: str
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    vehicle_number: Optional[str] = None
    installed_on: Optional[date] = None
    description: Optional[str]
    is_active: bool
    created_at: datetime
    updated_at: datetime
    component_types: List[VSKitComponentTypeOut] = []

    model_config = ConfigDict(from_attributes=True)


class VSKitPdfParsePreview(BaseModel):
    kit_name: str
    kit_number: str
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    vehicle_number: Optional[str] = None
    installed_on: Optional[date] = None
    components: List[VSKitComponentTypeCreate] = []
    total_raw: int
    total_serialized: int
    total_skipped: int


class VSTechnicianAdviceCreate(BaseModel):
    customer_voice: Optional[str] = Field(default=None, max_length=2000)
    technician_voice: Optional[str] = Field(default=None, max_length=2000)
    issue_to_resolve: Optional[str] = Field(default=None, max_length=2000)


class VSTechnicianAdviceUpdate(BaseModel):
    customer_voice: Optional[str] = Field(default=None, max_length=2000)
    technician_voice: Optional[str] = Field(default=None, max_length=2000)
    issue_to_resolve: Optional[str] = Field(default=None, max_length=2000)
    is_completed: Optional[bool] = None


class VSTechnicianAdviceOut(BaseModel):
    id: int
    complaint_id: int
    serial_number: str
    issue_to_resolve: str
    customer_voice: Optional[str] = None
    technician_voice: Optional[str] = None
    is_completed: bool = False
    completed_at: Optional[datetime] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSIssueMatrixImport(BaseModel):
    headers: List[str] = Field(..., min_length=1, max_length=100)
    rows: List[List[str]] = Field(..., max_length=10000)
    row_ids: List[str] = Field(default_factory=list)
    source_filename: str = Field(..., min_length=1, max_length=255)


class VSIssueMatrixConfigOut(BaseModel):
    headers: List[str]
    rows: List[List[str]]
    row_ids: List[str] = Field(default_factory=list)
    source_filename: str
    imported_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSComplaintIssueMatrixSelection(BaseModel):
    row_indexes: List[int] = Field(..., min_length=1, max_length=500)


class VSComplaintIssueMatrixItemOut(BaseModel):
    id: int
    complaint_id: int
    issue_code: str
    issue_row: List[str]
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# Vehicle Components & Replacement History
# ============================================================================

class VSVehicleComponentCreate(BaseModel):
    component_type_id: Optional[int] = None
    component_type: str = Field(..., max_length=50)
    component_label: str = Field(..., max_length=120)
    serial_number: str = Field(..., max_length=100)
    installed_date: Optional[date] = None


class VSComponentReplaceRequest(BaseModel):
    new_serial_number: str = Field(..., min_length=1, max_length=100)
    replaced_date: date
    reason: Optional[str] = None
    complaint_id: Optional[int] = None


class VSComponentHistoryOut(BaseModel):
    id: int
    vehicle_component_id: int
    old_serial_number: str
    new_serial_number: str
    replaced_date: date
    reason: Optional[str]
    replaced_by_id: Optional[int]
    replaced_by_name: Optional[str] = None
    complaint_id: Optional[int]
    item_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    component_name: Optional[str] = None
    work_order_no: Optional[str] = None
    vehicle_number: Optional[str] = None
    quantity: float = 1.0
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSReplacementItemOut(BaseModel):
    id: int
    item_id: Optional[int] = None
    component_name: str
    old_serial_number: str
    new_serial_number: str
    quantity: float
    replaced_date: date
    replaced_by_name: Optional[str] = None
    reason: Optional[str] = None
    complaint_id: Optional[int] = None
    work_order_no: Optional[str] = None
    vehicle_id: Optional[int] = None
    vehicle_number: Optional[str] = None


class VSReplacementWorkOrderGroupOut(BaseModel):
    group_key: str
    complaint_id: Optional[int] = None
    work_order_no: str
    vehicle_id: Optional[int] = None
    vehicle_number: str
    replaced_date: date
    components_changed_count: int
    items: List[VSReplacementItemOut] = []


class VSComponentFailureStatOut(BaseModel):
    item_id: Optional[int] = None
    component_name: str
    replacement_count: int
    total_quantity: float
    affected_vehicles_count: int
    work_orders: List[str] = []


class VSVehicleFailureStatOut(BaseModel):
    vehicle_id: Optional[int] = None
    vehicle_number: str
    replacement_count: int
    work_order_count: int
    top_component: str


class VSComponentReplacementDashboardOut(BaseModel):
    work_orders: List[VSReplacementWorkOrderGroupOut] = []
    flat_items: List[VSReplacementItemOut] = []
    top_components: List[VSComponentFailureStatOut] = []
    repeat_vehicles: List[VSVehicleFailureStatOut] = []
    total_replacements: int = 0
    unique_components_count: int = 0
    affected_vehicles_count: int = 0


class VSVehicleComponentOut(BaseModel):
    id: int
    vehicle_id: int
    component_type_id: Optional[int]
    component_type: str
    component_label: str
    serial_number: str
    installed_date: Optional[date]
    is_active: bool
    created_at: datetime
    updated_at: datetime
    history: List[VSComponentHistoryOut] = []

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# Retrofitted Vehicle
# ============================================================================

class VSVehicleCreate(BaseModel):
    vehicle_number: str = Field(..., max_length=40)
    chassis_number: Optional[str] = Field(None, max_length=80)
    kit_id: Optional[int] = None
    retrofit_date: Optional[date] = None
    owner_name: str = Field(..., max_length=120)
    owner_phone: str = Field(..., max_length=20)
    owner_address: Optional[str] = None
    warranty_expiry: Optional[date] = None
    total_mileage_km: float = 0.0
    components: List[VSVehicleComponentCreate] = []


class VSVehicleUpdate(BaseModel):
    chassis_number: Optional[str] = Field(None, max_length=80)
    owner_name: Optional[str] = Field(None, max_length=120)
    owner_phone: Optional[str] = Field(None, max_length=20)
    owner_address: Optional[str] = None
    warranty_expiry: Optional[date] = None
    last_service_date: Optional[date] = None
    total_mileage_km: Optional[float] = None
    is_active: Optional[bool] = None


class VSVehicleOut(BaseModel):
    id: int
    vehicle_number: str
    chassis_number: Optional[str]
    kit_id: Optional[int]
    kit_number: Optional[str] = None
    kit_name: Optional[str] = None
    retrofit_date: Optional[date]
    owner_name: str
    owner_phone: str
    owner_address: Optional[str]
    warranty_expiry: Optional[date]
    last_service_date: Optional[date]
    total_mileage_km: float
    qr_token: str
    is_active: bool
    created_at: datetime
    updated_at: datetime
    components: List[VSVehicleComponentOut] = []
    open_complaints_count: int = 0

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# Complaint Notes, Costs, Feedback
# ============================================================================

class VSComplaintNoteCreate(BaseModel):
    note: str = Field(..., min_length=1)


class VSComplaintNoteOut(BaseModel):
    id: int
    complaint_id: int
    author_id: Optional[int]
    author_name: str
    note: str
    is_status_change: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSServiceCostCreate(BaseModel):
    item_name: str = Field(..., max_length=120)
    quantity: float = 1.0
    unit_price: float
    tax_pct: float = 0.0


class VSServiceCostOut(BaseModel):
    id: int
    complaint_id: Optional[int]
    maintenance_id: Optional[int]
    item_name: str
    quantity: float
    unit_price: float
    tax_pct: float = 0.0
    total_price: float
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSServiceCostUpdate(BaseModel):
    item_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    quantity: Optional[float] = Field(default=None, ge=0.01)
    unit_price: Optional[float] = Field(default=None, ge=0)
    tax_pct: Optional[float] = Field(default=None, ge=0, le=100)


class VSServiceCatalogCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    rate: float = Field(default=0.0, ge=0)
    tax_pct: float = Field(default=0.0, ge=0, le=100)
    is_active: bool = True


class VSServiceCatalogUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    rate: Optional[float] = Field(default=None, ge=0)
    tax_pct: Optional[float] = Field(default=None, ge=0, le=100)
    is_active: Optional[bool] = None


class VSServiceCatalogOut(BaseModel):
    id: int
    name: str
    rate: float
    tax_pct: float
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSCustomerFeedbackCreate(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = None


class VSCustomerFeedbackOut(BaseModel):
    id: int
    complaint_id: int
    rating: int
    comment: Optional[str]
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# Complaints / Work Orders
# ============================================================================

class VSComplaintCreate(BaseModel):
    vehicle_id: Optional[int] = None
    kit_id: Optional[int] = None
    vehicle_number: Optional[str] = None
    affected_component_id: Optional[int] = None
    reported_by: str = Field(..., max_length=120)
    reported_phone: str = Field(..., max_length=20)
    reporter_address: Optional[str] = Field(None, max_length=500)
    source: Optional[str] = Field(None, max_length=40)
    category: str = Field(default="BREAKDOWN", max_length=40)
    service_location: Optional[str] = Field(None, max_length=120)
    service_type: Optional[str] = Field(None, max_length=100)
    odometer_reading: Optional[float] = Field(None, ge=0)
    est_delivery_date: Optional[date] = None
    severity: str = Field(default="MEDIUM", max_length=20)
    description: str
    gps_latitude: Optional[float] = None
    gps_longitude: Optional[float] = None
    gps_address: Optional[str] = Field(None, max_length=255)
    assigned_to_id: Optional[int] = None
    job_work_assigned_to_id: Optional[int] = None


class VSPublicComplaintCreate(BaseModel):
    vehicle_number: Optional[str] = None
    affected_component_id: Optional[int] = None
    reported_by: str = Field(..., max_length=120)
    reported_phone: str = Field(..., max_length=20)
    reporter_address: Optional[str] = Field(None, max_length=500)
    source: Optional[str] = Field(None, max_length=40)
    category: str = Field(default="BREAKDOWN", max_length=40)
    service_location: Optional[str] = Field(None, max_length=120)
    service_type: Optional[str] = Field(None, max_length=100)
    odometer_reading: Optional[float] = Field(None, ge=0)
    est_delivery_date: Optional[date] = None
    severity: str = Field(default="MEDIUM", max_length=20)
    description: Optional[str] = Field(default="", max_length=1000)
    gps_latitude: Optional[float] = None
    gps_longitude: Optional[float] = None
    gps_address: Optional[str] = Field(None, max_length=255)


class VSUniversalComplaintCreate(BaseModel):
    vehicle_number: str = Field(..., min_length=2, max_length=40)
    reported_by: str = Field(..., max_length=120)
    reported_phone: str = Field(..., max_length=20)
    reporter_address: Optional[str] = Field(None, max_length=500)
    source: Optional[str] = Field(None, max_length=40)
    category: str = Field(default="BREAKDOWN", max_length=40)
    service_location: Optional[str] = Field(None, max_length=120)
    service_type: Optional[str] = Field(None, max_length=100)
    odometer_reading: Optional[float] = Field(None, ge=0)
    est_delivery_date: Optional[date] = None
    severity: str = Field(default="MEDIUM", max_length=20)
    description: Optional[str] = Field(default="", max_length=1000)
    affected_component_id: Optional[int] = None
    gps_latitude: Optional[float] = None
    gps_longitude: Optional[float] = None
    gps_address: Optional[str] = Field(None, max_length=255)


class VSComplaintUpdate(BaseModel):
    status: Optional[str] = Field(None, max_length=30)
    severity: Optional[str] = Field(None, max_length=20)
    assigned_to_id: Optional[int] = None
    job_work_assigned_to_id: Optional[int] = None
    source: Optional[str] = Field(None, max_length=40)
    category: Optional[str] = Field(None, max_length=40)
    description: Optional[str] = None
    affected_component_id: Optional[int] = None
    resolution_summary: Optional[str] = None
    est_delivery_date: Optional[date] = None
    initial_checklist_url: Optional[str] = None
    can_data_collected: Optional[bool] = None
    master_checklist_url: Optional[str] = None
    complaints_8d_url: Optional[str] = None
    technician_remarks: Optional[str] = None
    vehicle_images: Optional[str] = None
    odometer_reading: Optional[float] = Field(None, ge=0)
    timer_started_at: Optional[datetime] = None
    timer_ended_at: Optional[datetime] = None
    service_hours: Optional[float] = Field(None, ge=0)
    service_type: Optional[str] = Field(None, max_length=100)
    service_location: Optional[str] = Field(None, max_length=120)
    pdi_motor_condition: Optional[Literal["GOOD", "AVERAGE", "BAD"]] = None
    pdi_charger: Optional[Literal["YES", "NO"]] = None
    reopen: Optional[bool] = None


class VSComplaintCloseRequest(BaseModel):
    resolution_summary: Optional[str] = None
    rating: Optional[int] = Field(None, ge=1, le=5)
    feedback_comment: Optional[str] = None
    bypass_otp: bool = False
    bypass_reason: Optional[str] = Field(None, max_length=500)


class VSCustomFieldDefinitionOut(BaseModel):
    id: int
    tab_id: int
    key: str
    label: str
    field_type: str
    is_required: bool
    is_visible: bool
    is_readonly: bool
    display_order: int
    department_id: Optional[str] = None
    placeholder: Optional[str] = None
    help_text: Optional[str] = None
    default_value: Optional[str] = None
    options: Optional[List[dict[str, Any]]] = None
    file_config: Optional[dict[str, Any]] = None
    user_config: Optional[dict[str, Any]] = None
    required_by_status: Optional[dict[str, bool]] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSComplaintCustomFieldValueOut(BaseModel):
    id: int
    complaint_id: int
    field_id: int
    value: Optional[str] = None
    file_metadata: Optional[dict[str, Any]] = None
    field: Optional[VSCustomFieldDefinitionOut] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSComplaintOut(BaseModel):
    id: int
    complaint_no: str
    invoice_no: Optional[str] = None
    vehicle_id: int
    vehicle_number: Optional[str] = None
    owner_name: Optional[str] = None
    owner_phone: Optional[str] = None
    affected_component_id: Optional[int]
    affected_component_label: Optional[str] = None
    affected_component_serial: Optional[str] = None
    reported_by: str
    reported_phone: str
    reporter_address: Optional[str] = None
    source: Optional[str] = None
    category: str
    severity: str
    description: str
    gps_latitude: Optional[float]
    gps_longitude: Optional[float]
    gps_address: Optional[str]
    registered_via: str
    status: str
    assigned_to_id: Optional[int]
    assigned_to_name: Optional[str] = None
    job_work_assigned_to_id: Optional[int] = None
    job_work_assigned_to_name: Optional[str] = None
    acknowledged_at: Optional[datetime]
    resolved_at: Optional[datetime]
    closed_at: Optional[datetime]
    resolution_summary: Optional[str]
    created_at: datetime
    updated_at: datetime
    notes: List[VSComplaintNoteOut] = []
    feedback: Optional[VSCustomerFeedbackOut] = None
    costs: List[VSServiceCostOut] = []
    custom_field_values: List[VSComplaintCustomFieldValueOut] = []
    otp_code: Optional[str] = None
    otp_expires_at: Optional[datetime] = None
    otp_verified: bool = False

    # New service workflow fields
    est_delivery_date: Optional[date] = None
    initial_checklist_url: Optional[str] = None
    can_data_collected: bool = False
    can_data_url: Optional[str] = None
    iot_data_url: Optional[str] = None
    master_checklist_url: Optional[str] = None
    complaints_8d_url: Optional[str] = None
    technician_remarks: Optional[str] = None
    vehicle_images: Optional[str] = None
    odometer_reading: Optional[float] = None
    timer_started_at: Optional[datetime] = None
    timer_ended_at: Optional[datetime] = None
    service_hours: Optional[float] = None
    service_type: str = "GENERAL"
    service_location: Optional[str] = None
    pdi_motor_condition: Optional[str] = None
    pdi_charger: Optional[str] = None
    complaints_total: int = 0
    complaints_completed: int = 0
    complaints_completion_pct: int = 0

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# OTP (One-Time Password) for Complaints
# ============================================================================

class VSSendOTPRequest(BaseModel):
    pass


class VSSendOTPResponse(BaseModel):
    success: bool
    message: str
    expires_at: datetime


class VSVerifyOTPRequest(BaseModel):
    otp_code: str = Field(..., min_length=6, max_length=6, pattern=r"^\d{6}$")


class VSVerifyOTPResponse(BaseModel):
    success: bool
    message: str


# ============================================================================
# Service Workflow File Uploads
# ============================================================================

class VSFileUploadResponse(BaseModel):
    url: str


class VSVehicleImagesUploadResponse(BaseModel):
    urls: List[str]


# ============================================================================
# Maintenance Schedules
# ============================================================================

class VSMaintenanceCreate(BaseModel):
    vehicle_id: int
    title: str = Field(..., max_length=150)
    service_type: str = Field(..., max_length=60)
    scheduled_date: date
    notes: Optional[str] = None
    technician_id: Optional[int] = None
    cost: float = 0.0


class VSMaintenanceUpdate(BaseModel):
    status: Optional[str] = Field(None, max_length=30)
    completed_date: Optional[date] = None
    notes: Optional[str] = None
    cost: Optional[float] = None
    technician_id: Optional[int] = None


class VSMaintenanceOut(BaseModel):
    id: int
    vehicle_id: int
    vehicle_number: Optional[str] = None
    title: str
    service_type: str
    scheduled_date: date
    completed_date: Optional[date]
    status: str
    notes: Optional[str]
    technician_id: Optional[int]
    technician_name: Optional[str] = None
    cost: float
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# Dashboard & Analytics
# ============================================================================

class VSDashboardKPIs(BaseModel):
    total_vehicles: int
    open_complaints: int
    critical_alerts: int
    pending_maintenance: int
    resolved_this_month: int
    avg_resolution_hours: float


class VSCategoryCount(BaseModel):
    category: str
    count: int


class VSSeverityCount(BaseModel):
    severity: str
    count: int


class VSStatusCount(BaseModel):
    status: str
    count: int


class VSAnomalyAlert(BaseModel):
    vehicle_id: int
    vehicle_number: str
    category: str
    complaints_count: int
    message: str


class VSDashboardOut(BaseModel):
    kpis: VSDashboardKPIs
    by_category: List[VSCategoryCount] = []
    by_severity: List[VSSeverityCount] = []
    by_status: List[VSStatusCount] = []
    recent_complaints: List[VSComplaintOut] = []
    anomalies: List[VSAnomalyAlert] = []


class VSPublicVehicleInfo(BaseModel):
    vehicle_id: int
    vehicle_number: str
    owner_name: str
    owner_phone: str
    kit_number: Optional[str] = None
    kit_name: Optional[str] = None
    warranty_expiry: Optional[date] = None
    components: List[VSVehicleComponentOut] = []


# ============================================================================
# Custom Fields for Vehicle Service
# ============================================================================

class VSCustomFieldTabCreate(BaseModel):
    name: str = Field(..., max_length=60)
    code: str = Field(..., max_length=40)
    description: Optional[str] = None
    icon: Optional[str] = None
    display_order: int = 0
    department_id: Optional[str] = None


class VSCustomFieldTabUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    icon: Optional[str] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None
    department_id: Optional[str] = None


class VSCustomFieldTabOut(BaseModel):
    id: int
    name: str
    code: str
    description: Optional[str] = None
    icon: Optional[str] = None
    display_order: int
    is_active: bool
    department_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VSCustomFieldDefinitionCreate(BaseModel):
    tab_id: int
    key: str = Field(..., max_length=60)
    label: str = Field(..., max_length=120)
    field_type: str = Field(default="text", max_length=30)  # text, number, date, timer, user, file, dropdown
    is_required: bool = False
    is_visible: bool = True
    is_readonly: bool = False
    display_order: int = 0
    department_id: Optional[str] = None
    placeholder: Optional[str] = None
    help_text: Optional[str] = None
    default_value: Optional[str] = None
    options: Optional[List[dict[str, Any]]] = None  # [{label, value, default}]
    file_config: Optional[dict[str, Any]] = None  # {allowed_extensions: [], max_size_mb: 10}
    user_config: Optional[dict[str, Any]] = None  # {filter_by_department: true, department_field: "department_id"}
    required_by_status: Optional[dict[str, bool]] = None  # {"OPEN": true, "ACKNOWLEDGED": true, ...}


class VSCustomFieldDefinitionUpdate(BaseModel):
    key: Optional[str] = None
    label: Optional[str] = None
    field_type: Optional[str] = None
    is_required: Optional[bool] = None
    is_visible: Optional[bool] = None
    is_readonly: Optional[bool] = None
    display_order: Optional[int] = None
    department_id: Optional[str] = None
    placeholder: Optional[str] = None
    help_text: Optional[str] = None
    default_value: Optional[str] = None
    options: Optional[List[dict[str, Any]]] = None
    file_config: Optional[dict[str, Any]] = None
    user_config: Optional[dict[str, Any]] = None
    required_by_status: Optional[dict[str, bool]] = None


class VSComplaintCustomFieldValueCreate(BaseModel):
    field_id: int
    value: Optional[str] = None
    file_metadata: Optional[dict[str, Any]] = None


class VSComplaintCustomFieldValueUpdate(BaseModel):
    value: Optional[str] = None
    file_metadata: Optional[dict[str, Any]] = None


class VSComplaintCustomFieldValueBulkSave(BaseModel):
    values: List[VSComplaintCustomFieldValueCreate]
