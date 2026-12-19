"""Pydantic schemas for KIT Installation Configuration (Products & BOM Templates)."""

from datetime import datetime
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
