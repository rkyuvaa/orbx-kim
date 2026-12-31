from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, Field, model_validator

from app.models.sales import SalesQuoteStatus


class SalesTemplateLineIn(BaseModel):
    item_id: Optional[int] = None
    product_name: str = Field(..., min_length=1, max_length=200)
    qty: float = Field(1.0, gt=0)
    unit_id: Optional[int] = None
    unit_name: Optional[str] = Field(None, max_length=60)
    unit_price: float = Field(0.0, ge=0)
    tax_rate_id: Optional[int] = None
    tax_pct: float = Field(0.0, ge=0, le=100)


class SalesTemplateLineOut(BaseModel):
    id: int
    item_id: Optional[int] = None
    product_name: str
    qty: float
    unit_id: Optional[int] = None
    unit_name: Optional[str] = None
    unit_price: float
    tax_rate_id: Optional[int] = None
    tax_pct: float

    model_config = {"from_attributes": True}


class SalesTemplateCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: Optional[str] = None
    is_active: bool = True
    lines: list[SalesTemplateLineIn] = Field(default_factory=list)


class SalesTemplateUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    description: Optional[str] = None
    is_active: Optional[bool] = None
    lines: Optional[list[SalesTemplateLineIn]] = None


class SalesTemplateOut(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    is_active: bool
    lines: list[SalesTemplateLineOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SalesQuotationLineIn(BaseModel):
    item_id: Optional[int] = None
    product_name: str = Field(..., min_length=1, max_length=200)
    qty: float = Field(1.0, gt=0)
    unit_id: Optional[int] = None
    unit_name: Optional[str] = Field(None, max_length=60)
    unit_price: float = Field(0.0, ge=0)
    tax_rate_id: Optional[int] = None
    tax_pct: float = Field(0.0, ge=0, le=100)


class SalesQuotationLineOut(BaseModel):
    id: int
    item_id: Optional[int] = None
    product_name: str
    qty: float
    unit_id: Optional[int] = None
    unit_name: Optional[str] = None
    unit_price: float
    tax_rate_id: Optional[int] = None
    tax_pct: float
    tax_amount: float
    line_total: float
    serial_numbers: Optional[str] = None

    model_config = {"from_attributes": True}


class SalesQuotationCreate(BaseModel):
    customer_id: Optional[int] = None
    customer_name: str = Field(..., min_length=1, max_length=200)
    customer_address: Optional[str] = None
    city: Optional[str] = Field(None, max_length=100)
    pin_code: Optional[str] = Field(None, max_length=20)
    customer_phone: Optional[str] = Field(None, max_length=30)

    template_id: Optional[int] = None
    quote_date: Optional[date] = None
    expiry_date: Optional[date] = None
    finance_company_id: Optional[int] = None

    vehicle_number: Optional[str] = Field(None, max_length=60)
    chassis_number: Optional[str] = Field(None, max_length=80)
    vehicle_year: Optional[str] = Field(None, max_length=20)
    do_number: Optional[str] = Field(None, max_length=80)
    down_payment: float = Field(0.0, ge=0)
    balance_by_finance: Optional[float] = Field(None, ge=0)

    notes: Optional[str] = None
    lines: list[SalesQuotationLineIn] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_dates(self):
        if self.quote_date and self.expiry_date and self.expiry_date < self.quote_date:
            raise ValueError("Expiry date cannot be earlier than quote date")
        return self


class SalesQuotationUpdate(BaseModel):
    customer_id: Optional[int] = None
    customer_name: Optional[str] = Field(None, min_length=1, max_length=200)
    customer_address: Optional[str] = None
    city: Optional[str] = Field(None, max_length=100)
    pin_code: Optional[str] = Field(None, max_length=20)
    customer_phone: Optional[str] = Field(None, max_length=30)

    template_id: Optional[int] = None
    quote_date: Optional[date] = None
    expiry_date: Optional[date] = None
    finance_company_id: Optional[int] = None

    vehicle_number: Optional[str] = Field(None, max_length=60)
    chassis_number: Optional[str] = Field(None, max_length=80)
    vehicle_year: Optional[str] = Field(None, max_length=20)
    do_number: Optional[str] = Field(None, max_length=80)
    down_payment: Optional[float] = Field(None, ge=0)
    balance_by_finance: Optional[float] = Field(None, ge=0)

    notes: Optional[str] = None
    lines: Optional[list[SalesQuotationLineIn]] = None


class SalesQuotationStatusUpdate(BaseModel):
    status: SalesQuoteStatus


class SalesQuotationOut(BaseModel):
    id: int
    quote_no: str
    order_no: Optional[str] = None
    invoice_no: Optional[str] = None
    status: SalesQuoteStatus

    customer_id: Optional[int] = None
    customer_name: str
    customer_address: Optional[str] = None
    city: Optional[str] = None
    pin_code: Optional[str] = None
    customer_phone: Optional[str] = None

    template_id: Optional[int] = None
    template_name: Optional[str] = None
    quote_date: date
    expiry_date: date
    finance_company_id: Optional[int] = None
    finance_company_name: Optional[str] = None

    vehicle_number: Optional[str] = None
    chassis_number: Optional[str] = None
    vehicle_year: Optional[str] = None
    do_number: Optional[str] = None
    down_payment: float
    balance_by_finance: float

    subtotal: float
    tax_total: float
    grand_total: float
    notes: Optional[str] = None
    stock_deducted: bool

    lines: list[SalesQuotationLineOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
