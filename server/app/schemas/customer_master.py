from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, Field


class CustomerVehicleOut(BaseModel):
    id: int
    vehicle_number: Optional[str] = None
    chassis_number: Optional[str] = None
    vehicle_year: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class CustomerSaleSummary(BaseModel):
    id: int
    quote_no: str
    order_no: Optional[str] = None
    invoice_no: Optional[str] = None
    status: str
    quote_date: date
    vehicle_number: Optional[str] = None
    chassis_number: Optional[str] = None
    grand_total: float


class CustomerInstallationSummary(BaseModel):
    id: int
    installation_number: str
    status: str
    product_name: Optional[str] = None
    vehicle_number: Optional[str] = None
    chassis_number: Optional[str] = None
    invoice_number: Optional[str] = None
    installation_scheduled: Optional[date] = None
    installation_completed_on: Optional[date] = None


class CustomerServiceHistorySummary(BaseModel):
    id: int
    complaint_no: str
    status: str
    vehicle_number: Optional[str] = None
    chassis_number: Optional[str] = None
    description: Optional[str] = None
    created_at: datetime


class CustomerMasterCreate(BaseModel):
    customer_name: str = Field(..., min_length=1, max_length=200)
    phone_number: Optional[str] = Field(None, max_length=30)
    address: Optional[str] = None
    city: Optional[str] = Field(None, max_length=100)
    pin_code: Optional[str] = Field(None, max_length=20)
    vehicle_number: Optional[str] = Field(None, max_length=60)
    chassis_number: Optional[str] = Field(None, max_length=80)
    vehicle_year: Optional[str] = Field(None, max_length=20)


class CustomerMasterUpdate(BaseModel):
    customer_name: Optional[str] = Field(None, min_length=1, max_length=200)
    phone_number: Optional[str] = Field(None, max_length=30)
    address: Optional[str] = None
    city: Optional[str] = Field(None, max_length=100)
    pin_code: Optional[str] = Field(None, max_length=20)
    vehicle_number: Optional[str] = Field(None, max_length=60)
    chassis_number: Optional[str] = Field(None, max_length=80)
    vehicle_year: Optional[str] = Field(None, max_length=20)


class CustomerMasterOut(BaseModel):
    id: int
    customer_code: str
    customer_name: str
    phone_number: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    pin_code: Optional[str] = None
    vehicle_number: Optional[str] = None
    chassis_number: Optional[str] = None
    vehicle_year: Optional[str] = None
    latest_invoice_no: Optional[str] = None
    is_active: bool
    vehicles: list[CustomerVehicleOut] = Field(default_factory=list)
    invoice_numbers: list[str] = Field(default_factory=list)
    installation_numbers: list[str] = Field(default_factory=list)
    service_count: int = 0
    created_at: datetime
    updated_at: datetime


class CustomerMasterDetailOut(CustomerMasterOut):
    invoices: list[CustomerSaleSummary] = Field(default_factory=list)
    installations: list[CustomerInstallationSummary] = Field(default_factory=list)
    service_history: list[CustomerServiceHistorySummary] = Field(default_factory=list)
