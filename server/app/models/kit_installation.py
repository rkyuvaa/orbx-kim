"""KIT Installation module models: Products & BOM Templates."""

from datetime import date, datetime
from decimal import Decimal
from typing import List, Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class KitProduct(Base):
    """Master product/component for KIT Installation BOMs (optionally linked to InvItem)."""

    __tablename__ = "kit_products"

    id: Mapped[int] = mapped_column(primary_key=True)
    part_number: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    serial_number: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    uom: Mapped[str] = mapped_column(String(30), default="PCS", server_default="PCS", nullable=False)
    is_serial_mandatory: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="0", nullable=False
    )
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    inv_item_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_items.id", ondelete="SET NULL"), index=True, nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1", nullable=False)
    inv_item_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_items.id", ondelete="SET NULL"), index=True, nullable=True
    )
    created_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    inv_item = relationship("InvItem", lazy="joined")


class KitBomTemplate(Base):
    """Bill of Materials (BOM) template for a KIT Installation."""

    __tablename__ = "kit_bom_templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    bom_code: Mapped[str] = mapped_column(String(60), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    uom: Mapped[str] = mapped_column(String(30), default="KIT", server_default="KIT", nullable=False)
    version: Mapped[str] = mapped_column(String(20), default="1.0", server_default="1.0", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1", nullable=False)
    inv_item_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("inv_items.id", ondelete="SET NULL"), index=True, nullable=True
    )
    created_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    lines: Mapped[List["KitBomLine"]] = relationship(
        "KitBomLine",
        back_populates="bom",
        cascade="all, delete-orphan",
        order_by="KitBomLine.sort_order, KitBomLine.id",
        lazy="selectin",
    )
    inv_item = relationship("InvItem", lazy="joined")


class KitBomLine(Base):
    """Component line inside a KIT BOM template."""

    __tablename__ = "kit_bom_lines"

    id: Mapped[int] = mapped_column(primary_key=True)
    bom_id: Mapped[int] = mapped_column(
        ForeignKey("kit_bom_templates.id", ondelete="CASCADE"), index=True, nullable=False
    )
    product_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("kit_products.id", ondelete="SET NULL"), index=True, nullable=True
    )
    part_number: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    product_name: Mapped[str] = mapped_column(String(200), nullable=False)
    serial_number: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(12, 3), default=Decimal("1"), server_default="1", nullable=False
    )
    uom: Mapped[str] = mapped_column(String(30), default="PCS", server_default="PCS", nullable=False)
    is_serial_mandatory: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="0", nullable=False
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    bom: Mapped["KitBomTemplate"] = relationship("KitBomTemplate", back_populates="lines")
    product: Mapped[Optional["KitProduct"]] = relationship("KitProduct", lazy="joined")


class KitInstallationRecord(Base):
    """KIT Installation execution record with Customer & Vehicle details."""

    __tablename__ = "kit_installations"

    id: Mapped[int] = mapped_column(primary_key=True)
    installation_number: Mapped[str] = mapped_column(
        String(60), unique=True, index=True, nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(30), default="SCHEDULED", server_default="SCHEDULED", index=True, nullable=False
    )
    bom_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("kit_bom_templates.id", ondelete="SET NULL"), index=True, nullable=True
    )
    sales_order_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("sales_quotations.id", ondelete="SET NULL"), index=True, nullable=True
    )

    # Customer Details
    vehicle_number: Mapped[Optional[str]] = mapped_column(String(60), index=True, nullable=True)
    invoice_number: Mapped[Optional[str]] = mapped_column(String(80), index=True, nullable=True)
    customer_name: Mapped[str] = mapped_column(String(200), nullable=False)
    contact_number: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    product_name: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    vehicle_model: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    vehicle_year: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    installation_scheduled: Mapped[Optional[date]] = mapped_column(Date, nullable=True)

    # Vehicle Details
    chassis_number: Mapped[Optional[str]] = mapped_column(String(100), index=True, nullable=True)
    engine_number: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    kit_number: Mapped[Optional[str]] = mapped_column(String(100), index=True, nullable=True)
    retro_fitment_centre: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    installation_completed_on: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    odometer_reading: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    prir_form_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    prir_form_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    final_qc_url: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    final_qc_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_by_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    bom: Mapped[Optional["KitBomTemplate"]] = relationship("KitBomTemplate", lazy="joined")
    components: Mapped[List["KitInstallationComponent"]] = relationship(
        "KitInstallationComponent",
        back_populates="installation",
        cascade="all, delete-orphan",
        order_by="KitInstallationComponent.sort_order, KitInstallationComponent.id",
        lazy="selectin",
    )


class KitInstallationComponent(Base):
    """Installed BOM component serial numbers captured for a KitInstallationRecord."""

    __tablename__ = "kit_installation_components"

    id: Mapped[int] = mapped_column(primary_key=True)
    installation_id: Mapped[int] = mapped_column(
        ForeignKey("kit_installations.id", ondelete="CASCADE"), index=True, nullable=False
    )
    bom_line_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("kit_bom_lines.id", ondelete="SET NULL"), nullable=True
    )
    part_number: Mapped[str] = mapped_column(String(80), nullable=False)
    product_name: Mapped[str] = mapped_column(String(200), nullable=False)
    serial_number: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    quantity: Mapped[Decimal] = mapped_column(
        Numeric(12, 3), default=Decimal("1"), server_default="1", nullable=False
    )
    uom: Mapped[str] = mapped_column(String(30), nullable=False)
    is_serial_mandatory: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="0", nullable=False
    )
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)

    installation: Mapped["KitInstallationRecord"] = relationship(
        "KitInstallationRecord", back_populates="components"
    )


class KitInstallationStage(Base):
    """Configurable Status Pills for KIT Installation (like CRM PipelineStages)."""

    __tablename__ = "kit_installation_stages"

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(60), unique=True, index=True, nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    color: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    order_index: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1", nullable=False)
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class KitVehicleModel(Base):
    """Configurable Vehicle Models for KIT Installation."""

    __tablename__ = "kit_vehicle_models"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    make: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
