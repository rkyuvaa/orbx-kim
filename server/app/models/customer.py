from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class CustomerMaster(Base):
    __tablename__ = "customer_masters"

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_code: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    customer_name: Mapped[str] = mapped_column(String(200), nullable=False, index=True)
    phone_number: Mapped[Optional[str]] = mapped_column(String(30), nullable=True, index=True)
    address: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    city: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    pin_code: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)

    vehicle_number: Mapped[Optional[str]] = mapped_column(String(60), nullable=True, index=True)
    chassis_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    vehicle_year: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    latest_invoice_no: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)

    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    vehicles: Mapped[list["CustomerVehicle"]] = relationship(
        "CustomerVehicle",
        back_populates="customer",
        cascade="all, delete-orphan",
        order_by="CustomerVehicle.id",
        lazy="selectin",
    )


class CustomerVehicle(Base):
    __tablename__ = "customer_vehicles"

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(
        ForeignKey("customer_masters.id", ondelete="CASCADE"), index=True, nullable=False
    )
    vehicle_number: Mapped[Optional[str]] = mapped_column(String(60), nullable=True, index=True)
    chassis_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True, index=True)
    vehicle_year: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    customer: Mapped["CustomerMaster"] = relationship("CustomerMaster", back_populates="vehicles")
