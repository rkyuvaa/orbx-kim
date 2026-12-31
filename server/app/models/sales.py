from datetime import date, datetime
import enum
from typing import Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Enum as SQLEnum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class SalesQuoteStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    SENT = "SENT"
    CONFIRMED = "CONFIRMED"
    INVOICED = "INVOICED"
    CANCELLED = "CANCELLED"


class SalesTemplate(Base):
    """Quotation template / combo pack containing pre-configured items and pricings."""

    __tablename__ = "sales_templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    lines: Mapped[list["SalesTemplateLine"]] = relationship(
        "SalesTemplateLine", back_populates="template", cascade="all, delete-orphan", order_by="SalesTemplateLine.id"
    )


class SalesTemplateLine(Base):
    __tablename__ = "sales_template_lines"

    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[int] = mapped_column(
        ForeignKey("sales_templates.id", ondelete="CASCADE"), index=True, nullable=False
    )
    item_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_items.id", ondelete="SET NULL"), index=True, nullable=True
    )
    product_name: Mapped[str] = mapped_column(String(200), nullable=False)
    qty: Mapped[float] = mapped_column(Numeric(14, 3), default=1, server_default="1", nullable=False)
    unit_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_units.id", ondelete="SET NULL"), nullable=True
    )
    unit_name: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    unit_price: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    tax_rate_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_tax_rates.id", ondelete="SET NULL"), nullable=True
    )
    tax_pct: Mapped[float] = mapped_column(Numeric(5, 2), default=0, server_default="0", nullable=False)

    template: Mapped["SalesTemplate"] = relationship("SalesTemplate", back_populates="lines")


class SalesQuotation(Base):
    __tablename__ = "sales_quotations"

    id: Mapped[int] = mapped_column(primary_key=True)
    quote_no: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    order_no: Mapped[Optional[str]] = mapped_column(String(64), unique=True, index=True, nullable=True)
    invoice_no: Mapped[Optional[str]] = mapped_column(String(64), unique=True, index=True, nullable=True)
    status: Mapped[SalesQuoteStatus] = mapped_column(
        SQLEnum(SalesQuoteStatus), default=SalesQuoteStatus.DRAFT, server_default="DRAFT", index=True, nullable=False
    )

    # Customer fields
    customer_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("customer_masters.id", ondelete="SET NULL"), nullable=True, index=True
    )
    customer_name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    customer_address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    city: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    pin_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    customer_phone: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)

    # Quote metadata
    template_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("sales_templates.id", ondelete="SET NULL"), nullable=True, index=True
    )
    template_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    quote_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    expiry_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    finance_company_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("finance_companies.id", ondelete="SET NULL"), nullable=True, index=True
    )
    finance_company_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)

    # Vehicle & Finance details
    vehicle_number: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    chassis_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    vehicle_year: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    do_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    down_payment: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    balance_by_finance: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)

    # Totals
    subtotal: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    tax_total: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    grand_total: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)

    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    stock_deducted: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)

    created_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    confirmed_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    confirmed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    template: Mapped[Optional["SalesTemplate"]] = relationship("SalesTemplate")
    finance_company = relationship("FinanceCompany")
    lines: Mapped[list["SalesQuotationLine"]] = relationship(
        "SalesQuotationLine", back_populates="quotation", cascade="all, delete-orphan", order_by="SalesQuotationLine.id"
    )


class SalesQuotationLine(Base):
    __tablename__ = "sales_quotation_lines"

    id: Mapped[int] = mapped_column(primary_key=True)
    quotation_id: Mapped[int] = mapped_column(
        ForeignKey("sales_quotations.id", ondelete="CASCADE"), index=True, nullable=False
    )
    item_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_items.id", ondelete="SET NULL"), index=True, nullable=True
    )
    product_name: Mapped[str] = mapped_column(String(200), nullable=False)
    qty: Mapped[float] = mapped_column(Numeric(14, 3), default=1, server_default="1", nullable=False)
    unit_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_units.id", ondelete="SET NULL"), nullable=True
    )
    unit_name: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    unit_price: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    tax_rate_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_tax_rates.id", ondelete="SET NULL"), nullable=True
    )
    tax_pct: Mapped[float] = mapped_column(Numeric(5, 2), default=0, server_default="0", nullable=False)
    tax_amount: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    line_total: Mapped[float] = mapped_column(Numeric(14, 2), default=0, server_default="0", nullable=False)
    serial_numbers: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    quotation: Mapped["SalesQuotation"] = relationship("SalesQuotation", back_populates="lines")
