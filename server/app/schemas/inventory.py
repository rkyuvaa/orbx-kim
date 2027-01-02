from datetime import date, datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.models.inventory import (
    InvAdjustmentType,
    InvDocStatus,
    InvMoveType,
    InvReturnType,
)


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
class InvStoreCreate(BaseModel):
    name: str = Field(..., max_length=120)
    code: str = Field(..., max_length=40)
    is_active: bool = True


class InvStoreUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=120)
    code: Optional[str] = Field(None, max_length=40)
    is_active: Optional[bool] = None


class InvStoreOut(ORMModel):
    id: int
    name: str
    code: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class InvLocationCreate(BaseModel):
    store_id: int
    name: str = Field(..., max_length=120)
    code: str = Field(..., max_length=40)
    is_default: Optional[bool] = False
    is_active: bool = True


class InvLocationUpdate(BaseModel):
    store_id: Optional[int] = None
    name: Optional[str] = Field(None, max_length=120)
    code: Optional[str] = Field(None, max_length=40)
    is_default: Optional[bool] = None
    is_active: Optional[bool] = None


class InvLocationOut(ORMModel):
    id: int
    store_id: int
    name: str
    code: str
    is_default: Optional[bool] = False
    is_active: bool
    created_at: datetime
    updated_at: datetime


class InvCategoryCreate(BaseModel):
    name: str = Field(..., max_length=120)
    code: str = Field(..., max_length=40)
    parent_id: Optional[int] = None
    is_active: bool = True


class InvCategoryUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=120)
    code: Optional[str] = Field(None, max_length=40)
    parent_id: Optional[int] = None
    is_active: Optional[bool] = None


class InvCategoryOut(ORMModel):
    id: int
    name: str
    code: str
    parent_id: Optional[int] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class InvUnitCreate(BaseModel):
    name: str = Field(..., max_length=60)
    code: str = Field(..., max_length=20)
    is_active: bool = True


class InvUnitUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=60)
    code: Optional[str] = Field(None, max_length=20)
    is_active: Optional[bool] = None


class InvUnitOut(ORMModel):
    id: int
    name: str
    code: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class InvBrandCreate(BaseModel):
    name: str = Field(..., max_length=120)
    code: str = Field(..., max_length=40)
    is_active: bool = True


class InvBrandUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=120)
    code: Optional[str] = Field(None, max_length=40)
    is_active: Optional[bool] = None


class InvBrandOut(ORMModel):
    id: int
    name: str
    code: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class InvSupplierCreate(BaseModel):
    name: str = Field(..., max_length=200)
    code: str = Field(..., max_length=40)
    contact_name: Optional[str] = Field(None, max_length=120)
    phone: Optional[str] = Field(None, max_length=40)
    email: Optional[str] = Field(None, max_length=120)
    address: Optional[str] = None
    gstin: Optional[str] = Field(None, max_length=20)
    credit_terms: Optional[str] = Field(None, max_length=120)
    is_active: bool = True


class InvSupplierUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=200)
    code: Optional[str] = Field(None, max_length=40)
    contact_name: Optional[str] = Field(None, max_length=120)
    phone: Optional[str] = Field(None, max_length=40)
    email: Optional[str] = Field(None, max_length=120)
    address: Optional[str] = None
    gstin: Optional[str] = Field(None, max_length=20)
    credit_terms: Optional[str] = Field(None, max_length=120)
    is_active: Optional[bool] = None


class InvSupplierOut(ORMModel):
    id: int
    name: str
    code: str
    contact_name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    gstin: Optional[str] = None
    credit_terms: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class InvTaxRateCreate(BaseModel):
    name: str = Field(..., max_length=60)
    rate: float = 0.0
    is_active: bool = True


class InvTaxRateUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=60)
    rate: Optional[float] = None
    is_active: Optional[bool] = None


class InvTaxRateOut(ORMModel):
    id: int
    name: str
    rate: float
    is_active: bool
    created_at: datetime
    updated_at: datetime


class InvItemCreate(BaseModel):
    sku: Optional[str] = Field(None, max_length=60)
    name: str = Field(..., max_length=200)
    category_id: Optional[int] = None
    unit_id: Optional[int] = None
    brand_id: Optional[int] = None
    default_supplier_id: Optional[int] = None
    tax_rate_id: Optional[int] = None
    item_type: str = Field("GOODS", max_length=20)
    tracking_mode: str = Field("BY_QUANTITY", max_length=20)
    sales_price: float = 0.0
    sales_tax_pct: float = 0.0
    purchase_price: float = 0.0
    purchase_tax_pct: float = 0.0
    internal_reference: Optional[str] = Field(None, max_length=100)
    barcode: Optional[str] = Field(None, max_length=100)
    hsn_sac_code: Optional[str] = Field(None, max_length=40)
    reorder_level: float = 0.0
    reorder_qty: float = 0.0
    is_active: bool = True


class InvItemUpdate(BaseModel):
    sku: Optional[str] = Field(None, max_length=60)
    name: Optional[str] = Field(None, max_length=200)
    category_id: Optional[int] = None
    unit_id: Optional[int] = None
    brand_id: Optional[int] = None
    default_supplier_id: Optional[int] = None
    tax_rate_id: Optional[int] = None
    item_type: Optional[str] = Field(None, max_length=20)
    tracking_mode: Optional[str] = Field(None, max_length=20)
    sales_price: Optional[float] = None
    sales_tax_pct: Optional[float] = None
    purchase_price: Optional[float] = None
    purchase_tax_pct: Optional[float] = None
    internal_reference: Optional[str] = Field(None, max_length=100)
    barcode: Optional[str] = Field(None, max_length=100)
    hsn_sac_code: Optional[str] = Field(None, max_length=40)
    reorder_level: Optional[float] = None
    reorder_qty: Optional[float] = None
    is_active: Optional[bool] = None


class InvItemOut(ORMModel):
    id: int
    sku: str
    name: str
    category_id: Optional[int] = None
    unit_id: Optional[int] = None
    brand_id: Optional[int] = None
    default_supplier_id: Optional[int] = None
    tax_rate_id: Optional[int] = None
    item_type: str
    tracking_mode: str
    sales_price: float
    sales_tax_pct: float
    purchase_price: float
    purchase_tax_pct: float
    internal_reference: Optional[str] = None
    barcode: Optional[str] = None
    hsn_sac_code: Optional[str] = None
    reorder_level: float
    reorder_qty: float
    is_active: bool
    current_stock_qty: float = 0
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Stock
# ---------------------------------------------------------------------------
class InvStockBalanceOut(ORMModel):
    id: int
    item_id: int
    store_id: int
    location_id: int
    batch_no: str
    serial_no: str
    expiry_date: Optional[date] = None
    qty: float
    reserved_qty: float = 0.0
    avg_cost: float
    updated_at: datetime


class InvBomSerialIn(BaseModel):
    bom_id: Optional[int] = None
    bom_line_id: Optional[int] = None
    bom_code: Optional[str] = Field(None, max_length=60)
    bom_name: Optional[str] = Field(None, max_length=200)
    bom_version: Optional[str] = Field(None, max_length=20)
    part_number: str = Field(..., min_length=1, max_length=80)
    product_name: str = Field(..., min_length=1, max_length=200)
    uom: str = Field(default="PCS", max_length=30)
    unit_index: int = Field(default=1, ge=1)
    serial_no: Optional[str] = Field(None, max_length=120)
    is_serial_mandatory: bool = False


class InvBomSerialOut(ORMModel):
    id: int
    bom_id: Optional[int] = None
    bom_line_id: Optional[int] = None
    bom_code: Optional[str] = None
    bom_name: Optional[str] = None
    bom_version: Optional[str] = None
    part_number: str
    product_name: str
    uom: str
    unit_index: int
    serial_no: Optional[str] = None
    is_serial_mandatory: bool


class InvItemBomSlotOut(BaseModel):
    bom_id: int
    bom_line_id: Optional[int] = None
    bom_code: str
    bom_name: str
    bom_version: str
    part_number: str
    product_name: str
    uom: str
    unit_index: int
    is_serial_mandatory: bool


class InvItemBomSummaryOut(BaseModel):
    has_bom: bool
    bom_id: Optional[int] = None
    bom_code: Optional[str] = None
    bom_name: Optional[str] = None
    bom_version: Optional[str] = None
    slots: List[InvItemBomSlotOut] = []


class InvSerialOut(ORMModel):
    id: int
    item_id: int
    serial_no: str
    status: str
    store_id: Optional[int] = None
    location_id: Optional[int] = None
    complaint_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    sales_order_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime
    bom_components: List[InvBomSerialOut] = []


class InvSerialBomComponentsUpdate(BaseModel):
    bom_components: List[InvBomSerialIn] = []


class InvBomPdfItemOut(BaseModel):
    part_number: str
    product_name: str
    serial_no: str = ""
    qty: float = 1.0


class InvBomPdfParseOut(BaseModel):
    reference: str = ""
    items: List[InvBomPdfItemOut] = []


class InvStockMoveOut(ORMModel):
    id: int
    item_id: int
    store_id: int
    location_id: int
    batch_no: str
    serial_no: str
    expiry_date: Optional[date] = None
    move_type: InvMoveType
    qty: float
    unit_cost: float
    total_cost: float
    document_no: Optional[str] = None
    source_doc_type: Optional[str] = None
    source_doc_id: Optional[int] = None
    created_by_id: Optional[int] = None
    created_at: datetime


# ---------------------------------------------------------------------------
# Transaction line schemas
# ---------------------------------------------------------------------------
class InvApprovalRuleCreate(BaseModel):
    doc_type: str = Field(..., pattern="^(PR|PO)$")
    min_amount: float = Field(0.0, ge=0)
    max_amount: Optional[float] = Field(None, ge=0)
    auto_approve: bool = False
    approver_role_id: Optional[int] = None
    is_active: bool = True


class InvApprovalRuleUpdate(BaseModel):
    doc_type: Optional[str] = Field(None, pattern="^(PR|PO)$")
    min_amount: Optional[float] = Field(None, ge=0)
    max_amount: Optional[float] = Field(None, ge=0)
    auto_approve: Optional[bool] = None
    approver_role_id: Optional[int] = None
    is_active: Optional[bool] = None


class InvApprovalRuleOut(ORMModel):
    id: int
    doc_type: str
    min_amount: float
    max_amount: Optional[float] = None
    auto_approve: bool
    approver_role_id: Optional[int] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class InvPurchaseRequestLineCreate(BaseModel):
    item_id: int
    qty: float = Field(..., gt=0)
    unit_id: Optional[int] = None
    est_unit_price: float = Field(0.0, ge=0)
    tax_rate_id: Optional[int] = None


class InvPurchaseRequestLineOut(ORMModel):
    id: int
    item_id: int
    qty: float
    unit_id: Optional[int] = None
    est_unit_price: float
    tax_rate_id: Optional[int] = None
    tax_pct: float = 0.0
    subtotal: float = 0.0
    tax_amount: float = 0.0
    total_amount: float = 0.0


class InvPurchaseRequestCreate(BaseModel):
    supplier_id: Optional[int] = None
    ship_to_location_id: Optional[int] = None
    vendor_reference: Optional[str] = Field(None, max_length=120)
    request_date: Optional[date] = None
    expected_date: Optional[date] = None
    notes: Optional[str] = None
    lines: List[InvPurchaseRequestLineCreate] = []


class InvPurchaseRequestUpdate(BaseModel):
    supplier_id: Optional[int] = None
    ship_to_location_id: Optional[int] = None
    vendor_reference: Optional[str] = Field(None, max_length=120)
    request_date: Optional[date] = None
    expected_date: Optional[date] = None
    notes: Optional[str] = None
    lines: Optional[List[InvPurchaseRequestLineCreate]] = None


class InvPurchaseRequestOut(ORMModel):
    id: int
    pr_number: str
    supplier_id: Optional[int] = None
    ship_to_location_id: Optional[int] = None
    vendor_reference: Optional[str] = None
    request_date: Optional[date] = None
    expected_date: Optional[date] = None
    status: InvDocStatus
    requested_by_id: Optional[int] = None
    approved_by_id: Optional[int] = None
    approved_at: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    untaxed_amount: float = 0.0
    tax_amount: float = 0.0
    total_amount: float = 0.0
    lines: List[InvPurchaseRequestLineOut] = []


class InvPurchaseOrderLineCreate(BaseModel):
    item_id: int
    qty: float = Field(..., gt=0)
    unit_id: Optional[int] = None
    unit_price: float = Field(0.0, ge=0)
    tax_rate_id: Optional[int] = None


class InvPurchaseOrderLineOut(ORMModel):
    id: int
    item_id: int
    qty: float
    unit_id: Optional[int] = None
    unit_price: float
    tax_rate_id: Optional[int] = None
    received_qty: float
    tax_pct: float = 0.0
    subtotal: float = 0.0
    tax_amount: float = 0.0
    total_amount: float = 0.0


class InvPurchaseOrderCreate(BaseModel):
    supplier_id: int
    ship_to_location_id: Optional[int] = None
    vendor_reference: Optional[str] = Field(None, max_length=120)
    order_date: Optional[date] = None
    expected_date: Optional[date] = None
    notes: Optional[str] = None
    lines: List[InvPurchaseOrderLineCreate] = []


class InvPurchaseOrderUpdate(BaseModel):
    supplier_id: Optional[int] = None
    ship_to_location_id: Optional[int] = None
    vendor_reference: Optional[str] = Field(None, max_length=120)
    order_date: Optional[date] = None
    expected_date: Optional[date] = None
    notes: Optional[str] = None
    lines: Optional[List[InvPurchaseOrderLineCreate]] = None


class InvPurchaseOrderOut(ORMModel):
    id: int
    po_number: str
    supplier_id: int
    ship_to_location_id: Optional[int] = None
    vendor_reference: Optional[str] = None
    order_date: Optional[date] = None
    status: InvDocStatus
    expected_date: Optional[date] = None
    requested_by_id: Optional[int] = None
    approved_by_id: Optional[int] = None
    approved_at: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    untaxed_amount: float = 0.0
    tax_amount: float = 0.0
    total_amount: float = 0.0
    lines: List[InvPurchaseOrderLineOut] = []


class InvGoodsReceiptLineCreate(BaseModel):
    item_id: int
    qty: float
    batch_no: str = ""
    serial_no: str = ""
    expiry_date: Optional[date] = None
    unit_cost: float = 0.0
    store_id: int
    location_id: int
    po_line_id: Optional[int] = None
    bom_serials: List[InvBomSerialIn] = []


class InvGoodsReceiptLineOut(ORMModel):
    id: int
    item_id: int
    qty: float
    batch_no: str
    serial_no: str
    expiry_date: Optional[date] = None
    unit_cost: float
    store_id: int
    location_id: int
    po_line_id: Optional[int] = None
    bom_serials: List[InvBomSerialOut] = []


class InvGoodsReceiptCreate(BaseModel):
    po_id: Optional[int] = None
    supplier_id: int
    receipt_date: date
    notes: Optional[str] = None
    lines: List[InvGoodsReceiptLineCreate] = []


class InvGoodsReceiptUpdate(BaseModel):
    po_id: Optional[int] = None
    supplier_id: Optional[int] = None
    receipt_date: Optional[date] = None
    notes: Optional[str] = None
    lines: Optional[List[InvGoodsReceiptLineCreate]] = None


class InvGoodsReceiptOut(ORMModel):
    id: int
    gr_number: str
    po_id: Optional[int] = None
    supplier_id: int
    status: InvDocStatus
    receipt_date: date
    received_by_id: Optional[int] = None
    approved_by_id: Optional[int] = None
    approved_at: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    lines: List[InvGoodsReceiptLineOut] = []


class InvIssueLineCreate(BaseModel):
    item_id: int
    qty: float
    batch_no: str = ""
    serial_no: str = ""
    unit_cost: float = 0.0
    store_id: Optional[int] = None
    location_id: Optional[int] = None


class InvIssueLineOut(ORMModel):
    id: int
    item_id: int
    qty: float
    batch_no: str
    serial_no: str
    unit_cost: float
    store_id: Optional[int] = None
    location_id: Optional[int] = None
    is_done: bool = False
    done_at: Optional[datetime] = None
    done_by_id: Optional[int] = None


class InvIssueMarkDoneRequest(BaseModel):
    line_ids: Optional[List[int]] = None
    store_id: int
    location_id: int
    serial_numbers: Optional[dict[int, List[str]]] = None


class InvIssueCreate(BaseModel):
    complaint_id: int
    vehicle_id: Optional[int] = None
    issue_date: date
    notes: Optional[str] = None
    lines: List[InvIssueLineCreate] = []


class InvIssueUpdate(BaseModel):
    complaint_id: Optional[int] = None
    vehicle_id: Optional[int] = None
    issue_date: Optional[date] = None
    notes: Optional[str] = None
    lines: Optional[List[InvIssueLineCreate]] = None


class InvIssueOut(ORMModel):
    id: int
    issue_number: str
    complaint_id: Optional[int] = None
    work_order_number: Optional[str] = None
    sales_quotation_id: Optional[int] = None
    sales_order_number: Optional[str] = None
    vehicle_id: Optional[int] = None
    status: InvDocStatus
    issue_date: date
    issued_by_id: Optional[int] = None
    raised_by_name: Optional[str] = None
    approved_by_id: Optional[int] = None
    issued_by_name: Optional[str] = None
    approved_at: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    lines: List[InvIssueLineOut] = []


class InvReturnLineCreate(BaseModel):
    item_id: int
    qty: float
    batch_no: str = ""
    serial_no: str = ""
    store_id: int
    location_id: int


class InvReturnLineOut(ORMModel):
    id: int
    item_id: int
    qty: float
    batch_no: str
    serial_no: str
    unit_cost: float
    store_id: int
    location_id: int


class InvReturnCreate(BaseModel):
    return_type: InvReturnType
    complaint_id: Optional[int] = None
    supplier_id: Optional[int] = None
    return_date: date
    notes: Optional[str] = None
    lines: List[InvReturnLineCreate] = []


class InvReturnUpdate(BaseModel):
    return_type: Optional[InvReturnType] = None
    complaint_id: Optional[int] = None
    supplier_id: Optional[int] = None
    return_date: Optional[date] = None
    notes: Optional[str] = None
    lines: Optional[List[InvReturnLineCreate]] = None


class InvReturnOut(ORMModel):
    id: int
    return_number: str
    return_type: InvReturnType
    complaint_id: Optional[int] = None
    supplier_id: Optional[int] = None
    status: InvDocStatus
    return_date: date
    approved_by_id: Optional[int] = None
    approved_at: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    lines: List[InvReturnLineOut] = []


class InvTransferLineCreate(BaseModel):
    item_id: int
    qty: float
    batch_no: str = ""
    serial_no: str = ""
    expiry_date: Optional[date] = None
    from_location_id: int
    to_location_id: int


class InvTransferLineOut(ORMModel):
    id: int
    item_id: int
    qty: float
    batch_no: str
    serial_no: str
    expiry_date: Optional[date] = None
    from_location_id: int
    to_location_id: int


class InvTransferCreate(BaseModel):
    from_store_id: int
    to_store_id: int
    transfer_date: date
    notes: Optional[str] = None
    lines: List[InvTransferLineCreate] = []


class InvTransferUpdate(BaseModel):
    from_store_id: Optional[int] = None
    to_store_id: Optional[int] = None
    transfer_date: Optional[date] = None
    notes: Optional[str] = None
    lines: Optional[List[InvTransferLineCreate]] = None


class InvTransferOut(ORMModel):
    id: int
    transfer_number: str
    from_store_id: int
    to_store_id: int
    status: InvDocStatus
    transfer_date: date
    approved_by_id: Optional[int] = None
    approved_at: Optional[datetime] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    lines: List[InvTransferLineOut] = []


class InvAdjustmentLineCreate(BaseModel):
    item_id: int
    qty: float
    batch_no: str = ""
    serial_no: str = ""
    unit_cost: float = 0.0
    store_id: int
    location_id: int


class InvAdjustmentLineOut(ORMModel):
    id: int
    item_id: int
    qty: float
    batch_no: str
    serial_no: str
    unit_cost: float
    store_id: int
    location_id: int


class InvAdjustmentCreate(BaseModel):
    adjustment_type: InvAdjustmentType
    reason: Optional[str] = None
    adj_date: date
    lines: List[InvAdjustmentLineCreate] = []


class InvAdjustmentUpdate(BaseModel):
    adjustment_type: Optional[InvAdjustmentType] = None
    reason: Optional[str] = None
    adj_date: Optional[date] = None
    lines: Optional[List[InvAdjustmentLineCreate]] = None


class InvAdjustmentOut(ORMModel):
    id: int
    adj_number: str
    adjustment_type: InvAdjustmentType
    reason: Optional[str] = None
    status: InvDocStatus
    adj_date: date
    approved_by_id: Optional[int] = None
    approved_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    lines: List[InvAdjustmentLineOut] = []


# ---------------------------------------------------------------------------
# Dashboard & reports
# ---------------------------------------------------------------------------
class InvLowStockItem(BaseModel):
    item_id: int
    sku: str
    name: str
    available_qty: float
    reorder_level: float
    reorder_qty: float


class InvPendingDoc(BaseModel):
    id: int
    number: str
    status: str
    date: Optional[str] = None


class InvIssuedToJob(BaseModel):
    issue_id: int
    issue_number: str
    complaint_id: int
    complaint_no: str
    vehicle_number: Optional[str] = None
    qty: float
    total_cost: float


class InvRecentMove(BaseModel):
    id: int
    item_id: int
    item_name: str
    move_type: str
    qty: float
    total_cost: float
    document_no: Optional[str] = None
    created_at: datetime


class InvDashboardOut(BaseModel):
    total_stock_value: float
    low_stock: List[InvLowStockItem] = []
    out_of_stock: List[InvLowStockItem] = []
    pending_purchase_orders: List[InvPendingDoc] = []
    pending_goods_receipts: List[InvPendingDoc] = []
    issued_to_open_jobs: List[InvIssuedToJob] = []
    recent_movements: List[InvRecentMove] = []


class InvValuationRow(BaseModel):
    item_id: int
    sku: str
    name: str
    qty: float
    avg_cost: float
    total_value: float


class InvUsageRow(BaseModel):
    item_id: int
    sku: str
    name: str
    qty: float
    total_cost: float


class InvNonMovingRow(BaseModel):
    item_id: int
    sku: str
    name: str
    qty: float
    last_move_date: Optional[datetime] = None


# ---------------------------------------------------------------------------
# Item master import
# ---------------------------------------------------------------------------
class InvItemImportRow(BaseModel):
    item_id: Optional[str] = Field(None, max_length=40)
    name: str = Field(..., max_length=200)
    category: Optional[str] = Field(None, max_length=120)
    unit: Optional[str] = Field(None, max_length=60)
    item_type: Optional[str] = Field(None, max_length=20)
    tracking_mode: Optional[str] = Field(None, max_length=20)
    current_stock_qty: Optional[str] = Field(None, max_length=40)
    serial_numbers: Optional[str] = Field(None, max_length=2000)
    sales_price: Optional[str] = Field(None, max_length=40)
    sales_tax_pct: Optional[str] = Field(None, max_length=40)
    purchase_price: Optional[str] = Field(None, max_length=40)
    purchase_tax_pct: Optional[str] = Field(None, max_length=40)
    internal_reference: Optional[str] = Field(None, max_length=100)
    barcode: Optional[str] = Field(None, max_length=100)
    hsn_sac_code: Optional[str] = Field(None, max_length=40)


class InvItemImportRequest(BaseModel):
    rows: List[InvItemImportRow] = []


class InvItemImportResult(BaseModel):
    created: int = 0
    updated: int = 0
    stock_adjusted: int = 0
    skipped: int = 0
    failed: int = 0
    errors: List[str] = []


# ---------------------------------------------------------------------------
# Goods Receipt & Adjustment bulk import
# ---------------------------------------------------------------------------
class InvGrImportRow(BaseModel):
    doc_ref: Optional[str] = Field(None, max_length=80)
    supplier: str = Field(..., max_length=200)
    receipt_date: Optional[str] = Field(None, max_length=40)
    item: str = Field(..., max_length=200)
    qty: str = Field(..., max_length=40)
    serial_numbers: Optional[str] = Field(None, max_length=4000)
    component_serials: Optional[str] = Field(None, max_length=4000)
    unit_cost: Optional[str] = Field(None, max_length=40)
    notes: Optional[str] = Field(None, max_length=1000)


class InvGrImportRequest(BaseModel):
    rows: List[InvGrImportRow] = []
    auto_approve: bool = False


class InvAdjImportRow(BaseModel):
    doc_ref: Optional[str] = Field(None, max_length=80)
    adjustment_type: Optional[str] = Field(None, max_length=40)
    adj_date: Optional[str] = Field(None, max_length=40)
    store: Optional[str] = Field(None, max_length=120)
    location: Optional[str] = Field(None, max_length=120)
    item: str = Field(..., max_length=200)
    qty: str = Field(..., max_length=40)
    serial_numbers: Optional[str] = Field(None, max_length=4000)
    unit_cost: Optional[str] = Field(None, max_length=40)
    reason: Optional[str] = Field(None, max_length=1000)


class InvAdjImportRequest(BaseModel):
    rows: List[InvAdjImportRow] = []
    auto_approve: bool = False


class InvDocImportResult(BaseModel):
    documents_created: int = 0
    lines_created: int = 0
    failed: int = 0
    errors: List[str] = []


# ---------------------------------------------------------------------------
# Goods Receipt PDF Import (Traceability Report)
# ---------------------------------------------------------------------------
class InvGrPdfParsedRow(BaseModel):
    row_index: int
    reference: str
    part_number: str
    product_name: str
    receipt_date: str
    serial_no: str = ""
    qty: float
    item_id: Optional[int] = None
    matched_item_name: Optional[str] = None
    tracking_mode: Optional[str] = None
    status: str  # READY | NEW_PRODUCT | ERROR
    message: Optional[str] = None


class InvGrPdfPreviewResponse(BaseModel):
    reference: str = ""
    total_rows: int = 0
    ready_count: int = 0
    new_items_count: int = 0
    error_count: int = 0
    rows: List[InvGrPdfParsedRow] = []


class InvGrPdfConfirmRow(BaseModel):
    reference: str
    item_id: int
    receipt_date: str
    serial_no: str = ""
    qty: float


class InvGrPdfConfirmRequest(BaseModel):
    supplier_id: int
    auto_approve: bool = False
    rows: List[InvGrPdfConfirmRow] = []