"""Pydantic schemas for KIT Installation Configuration (Products & BOM Templates)."""

from datetime import date, datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator


# ---------------------------------------------------------------------------
# Products
# ---------------------------------------------------------------------------
class KitProductBase(BaseModel):
    part_number: str = Field(..., min_length=1, max_length=80)
    name: str = Field(..., min_length=1, max_length=200)
    serial_number: Optional[str] = Field(None, max_length=120)
    uom: str = Field(default="PCS", min_length=1, max_length=30)
    is_serial_mandatory: bool = False
    description: Optional[str] = None
    inv_item_id: Optional[int] = None
    is_active: bool = True

    @field_validator("part_number", "name", "uom")
    @classmethod
    def strip_required(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned

    @field_validator("serial_number")
    @classmethod
    def strip_optional_serial(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class KitProductCreate(KitProductBase):
    pass


class KitProductUpdate(BaseModel):
    part_number: Optional[str] = Field(None, min_length=1, max_length=80)
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    serial_number: Optional[str] = Field(None, max_length=120)
    uom: Optional[str] = Field(None, min_length=1, max_length=30)
    is_serial_mandatory: Optional[bool] = None
    description: Optional[str] = None
    inv_item_id: Optional[int] = None
    is_active: Optional[bool] = None


class KitProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    part_number: str
    name: str
    serial_number: Optional[str] = None
    uom: str
    is_serial_mandatory: bool
    description: Optional[str] = None
    inv_item_id: Optional[int] = None
    inv_item_sku: Optional[str] = None
    inv_item_name: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class KitProductImportRequest(BaseModel):
    rows: List[Dict[str, Any]]
    duplicate_mode: str = Field(default="SKIP", pattern="^(SKIP|UPDATE)$")


class KitImportResult(BaseModel):
    created_count: int = 0
    updated_count: int = 0
    skipped_count: int = 0
    boms_created: int = 0
    boms_updated: int = 0
    lines_imported: int = 0
    errors: List[str] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# BOM Templates & Lines
# ---------------------------------------------------------------------------
class KitBomLineIn(BaseModel):
    product_id: Optional[int] = None
    part_number: str = Field(..., min_length=1, max_length=80)
    product_name: str = Field(..., min_length=1, max_length=200)
    serial_number: Optional[str] = Field(None, max_length=120)
    quantity: Decimal = Field(default=Decimal("1"), gt=0)
    uom: str = Field(default="PCS", min_length=1, max_length=30)
    is_serial_mandatory: bool = False
    sort_order: int = 0

    @field_validator("part_number", "product_name", "uom")
    @classmethod
    def strip_required(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned

    @field_validator("serial_number")
    @classmethod
    def strip_optional_serial(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class KitBomLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    bom_id: int
    product_id: Optional[int] = None
    part_number: str
    product_name: str
    serial_number: Optional[str] = None
    quantity: float
    uom: str
    is_serial_mandatory: bool
    sort_order: int


class KitBomTemplateBase(BaseModel):
    bom_code: str = Field(..., min_length=1, max_length=60)
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = None
    uom: str = Field(default="KIT", min_length=1, max_length=30)
    version: str = Field(default="1.0", min_length=1, max_length=20)
    is_active: bool = True
    inv_item_id: Optional[int] = None

    @field_validator("bom_code", "name", "uom", "version")
    @classmethod
    def strip_required(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Field cannot be empty")
        return cleaned


class KitBomTemplateCreate(KitBomTemplateBase):
    lines: List[KitBomLineIn] = Field(default_factory=list)


class KitBomTemplateUpdate(BaseModel):
    bom_code: Optional[str] = Field(None, min_length=1, max_length=60)
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = None
    uom: Optional[str] = Field(None, min_length=1, max_length=30)
    version: Optional[str] = Field(None, min_length=1, max_length=20)
    is_active: Optional[bool] = None
    inv_item_id: Optional[int] = None
    lines: Optional[List[KitBomLineIn]] = None


class KitBomTemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    bom_code: str
    name: str
    description: Optional[str] = None
    uom: str
    version: str
    is_active: bool
    inv_item_id: Optional[int] = None
    inv_item_sku: Optional[str] = None
    inv_item_name: Optional[str] = None
    lines: List[KitBomLineOut] = Field(default_factory=list)
    line_count: int = 0
    mandatory_serial_count: int = 0
    created_at: datetime
    updated_at: datetime


class KitBomImportRequest(BaseModel):
    bom_code: Optional[str] = Field(None, max_length=60)
    bom_name: Optional[str] = Field(None, max_length=200)
    bom_uom: str = Field(default="KIT", max_length=30)
    bom_version: str = Field(default="1.0", max_length=20)
    description: Optional[str] = None
    inv_item_id: Optional[int] = None
    auto_create_products: bool = True
    replace_existing_lines: bool = False
    rows: List[Dict[str, Any]]


# ---------------------------------------------------------------------------
# Installation Records
# ---------------------------------------------------------------------------
class KitInstallationComponentIn(BaseModel):
    bom_line_id: Optional[int] = None
    part_number: str = Field(..., min_length=1, max_length=80)
    product_name: str = Field(..., min_length=1, max_length=200)
    serial_number: Optional[str] = Field(None, max_length=120)
    quantity: Decimal = Field(default=Decimal("1"), gt=0)
    uom: str = Field(..., min_length=1, max_length=30)
    is_serial_mandatory: bool = False
    sort_order: int = 0


class KitInstallationComponentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    installation_id: int
    bom_line_id: Optional[int] = None
    part_number: str
    product_name: str
    serial_number: Optional[str] = None
    quantity: float
    uom: str
    is_serial_mandatory: bool
    sort_order: int


class KitInstallationCreate(BaseModel):
    status: str = Field(default="SCHEDULED", min_length=1, max_length=60)
    bom_id: Optional[int] = None
    sales_order_id: Optional[int] = None

    # Customer Details
    vehicle_number: Optional[str] = Field(None, max_length=60)
    invoice_number: Optional[str] = Field(None, max_length=80)
    customer_name: str = Field(..., min_length=1, max_length=200)
    contact_number: Optional[str] = Field(None, max_length=40)
    product_name: Optional[str] = Field(None, max_length=200)
    vehicle_model: Optional[str] = Field(None, max_length=120)
    vehicle_year: Optional[str] = Field(None, max_length=20)
    installation_scheduled: Optional[date] = None

    # Vehicle Details
    chassis_number: Optional[str] = Field(None, max_length=100)
    engine_number: Optional[str] = Field(None, max_length=100)
    kit_number: Optional[str] = Field(None, max_length=100)
    retro_fitment_centre: Optional[str] = Field(None, max_length=200)
    installation_completed_on: Optional[date] = None
    odometer_reading: Optional[str] = Field(None, max_length=60)
    prir_form_url: Optional[str] = Field(None, max_length=500)
    prir_form_name: Optional[str] = Field(None, max_length=255)
    final_qc_url: Optional[str] = Field(None, max_length=500)
    final_qc_name: Optional[str] = Field(None, max_length=255)

    notes: Optional[str] = None
    components: List[KitInstallationComponentIn] = Field(default_factory=list)

    @field_validator("customer_name")
    @classmethod
    def strip_customer_name(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Customer Name is required")
        return cleaned


class KitInstallationUpdate(BaseModel):
    status: Optional[str] = Field(None, min_length=1, max_length=60)
    bom_id: Optional[int] = None
    sales_order_id: Optional[int] = None

    vehicle_number: Optional[str] = Field(None, max_length=60)
    invoice_number: Optional[str] = Field(None, max_length=80)
    customer_name: Optional[str] = Field(None, min_length=1, max_length=200)
    contact_number: Optional[str] = Field(None, max_length=40)
    product_name: Optional[str] = Field(None, max_length=200)
    vehicle_model: Optional[str] = Field(None, max_length=120)
    vehicle_year: Optional[str] = Field(None, max_length=20)
    installation_scheduled: Optional[date] = None

    chassis_number: Optional[str] = Field(None, max_length=100)
    engine_number: Optional[str] = Field(None, max_length=100)
    kit_number: Optional[str] = Field(None, max_length=100)
    retro_fitment_centre: Optional[str] = Field(None, max_length=200)
    installation_completed_on: Optional[date] = None
    odometer_reading: Optional[str] = Field(None, max_length=60)
    prir_form_url: Optional[str] = Field(None, max_length=500)
    prir_form_name: Optional[str] = Field(None, max_length=255)
    final_qc_url: Optional[str] = Field(None, max_length=500)
    final_qc_name: Optional[str] = Field(None, max_length=255)

    notes: Optional[str] = None
    components: Optional[List[KitInstallationComponentIn]] = None


class KitInstallationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    installation_number: str
    status: str
    bom_id: Optional[int] = None
    bom_code: Optional[str] = None
    bom_name: Optional[str] = None
    sales_order_id: Optional[int] = None

    vehicle_number: Optional[str] = None
    invoice_number: Optional[str] = None
    customer_name: str
    contact_number: Optional[str] = None
    product_name: Optional[str] = None
    vehicle_model: Optional[str] = None
    vehicle_year: Optional[str] = None
    installation_scheduled: Optional[date] = None

    chassis_number: Optional[str] = None
    engine_number: Optional[str] = None
    kit_number: Optional[str] = None
    retro_fitment_centre: Optional[str] = None
    installation_completed_on: Optional[date] = None
    odometer_reading: Optional[str] = None
    prir_form_url: Optional[str] = None
    prir_form_name: Optional[str] = None
    final_qc_url: Optional[str] = None
    final_qc_name: Optional[str] = None

    notes: Optional[str] = None
    components: List[KitInstallationComponentOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class KitFileUploadOut(BaseModel):
    url: str
    filename: str


class KitSalesOrderItemSerialsOut(BaseModel):
    item_id: Optional[int] = None
    product_name: str
    bom_id: Optional[int] = None
    serial_numbers: List[str] = Field(default_factory=list)


class KitSalesOrderVehicleOut(BaseModel):
    sales_order_id: int
    order_no: Optional[str] = None
    invoice_no: Optional[str] = None
    vehicle_number: str
    customer_name: str
    contact_number: Optional[str] = None
    product_name: Optional[str] = None
    bom_id: Optional[int] = None
    kit_number: Optional[str] = None
    vehicle_year: Optional[str] = None
    chassis_number: Optional[str] = None
    items: List[KitSalesOrderItemSerialsOut] = Field(default_factory=list)


class KitSerialComponentSlotOut(BaseModel):
    bom_id: Optional[int] = None
    bom_line_id: Optional[int] = None
    bom_code: Optional[str] = None
    bom_name: Optional[str] = None
    bom_version: Optional[str] = None
    part_number: str
    product_name: str
    uom: str
    unit_index: int
    is_serial_mandatory: bool
    has_linked_serial: bool
    serial_no: Optional[str] = None


class KitSerialComponentsOut(BaseModel):
    kit_number: str
    found_in_inventory: bool
    has_linked_components: bool
    bom_id: Optional[int] = None
    bom_code: Optional[str] = None
    bom_name: Optional[str] = None
    bom_version: Optional[str] = None
    slots: List[KitSerialComponentSlotOut] = Field(default_factory=list)


class KitVerifyComponentIn(BaseModel):
    part_number: str = Field(..., min_length=1, max_length=80)
    serial_number: str = Field(..., min_length=1, max_length=120)
    already_scanned: List[str] = Field(default_factory=list)


class KitVerifyComponentOut(BaseModel):
    matched: bool
    message: str


# ---------------------------------------------------------------------------
# Configurable Vehicle Models
# ---------------------------------------------------------------------------
class KitVehicleModelCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    make: Optional[str] = Field(None, max_length=120)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Vehicle Model name is required")
        return cleaned


class KitVehicleModelUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    make: Optional[str] = Field(None, max_length=120)
    is_active: Optional[bool] = None


class KitVehicleModelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    make: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Configurable Status Pills (Stages)
# ---------------------------------------------------------------------------
class KitInstallationStageCreate(BaseModel):
    key: str = Field(..., min_length=1, max_length=60, pattern="^[a-z0-9_-]+$")
    label: str = Field(..., min_length=1, max_length=120)
    color: Optional[str] = Field(None, max_length=20)
    order_index: int = Field(default=0, ge=0)
    enabled: bool = True
    is_completed: bool = False


class KitInstallationStageUpdate(BaseModel):
    label: Optional[str] = Field(None, min_length=1, max_length=120)
    color: Optional[str] = Field(None, max_length=20)
    order_index: Optional[int] = Field(None, ge=0)
    enabled: Optional[bool] = None
    is_completed: Optional[bool] = None


class KitInstallationStageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    key: str
    label: str
    color: Optional[str] = None
    order_index: int
    enabled: bool
    is_completed: bool
    count: int = 0
    created_at: datetime
    updated_at: datetime
