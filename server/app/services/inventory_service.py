"""Inventory posting and valuation logic.

All stock mutations run inside the caller's DB transaction. Weighted-average
cost is maintained per stock-balance key (item/store/location/batch/serial/
expiry). Every mutation appends an immutable ``InvStockMove`` ledger row.
"""

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.models.inventory import (
    InvAdjustment,
    InvDocStatus,
    InvGoodsReceipt,
    InvIssue,
    InvItem,
    InvMoveType,
    InvReturn,
    InvReturnType,
    InvSerial,
    InvSerialBomComponent,
    InvSerialStatus,
    InvStockBalance,
    InvStockMove,
    InvTransfer,
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _lock_balance(
    db: Session,
    item_id: int,
    store_id: int,
    location_id: int,
    batch_no: str,
    serial_no: str,
    expiry_date,
) -> InvStockBalance:
    query = db.query(InvStockBalance).filter(
        InvStockBalance.item_id == item_id,
        InvStockBalance.store_id == store_id,
        InvStockBalance.location_id == location_id,
        InvStockBalance.batch_no == (batch_no or ""),
        InvStockBalance.serial_no == (serial_no or ""),
        InvStockBalance.expiry_date.is_(expiry_date)
        if expiry_date is not None
        else InvStockBalance.expiry_date.is_(None),
    )
    bind = db.get_bind()
    if bind is not None and bind.dialect.name != "sqlite":
        query = query.with_for_update()

    bal = query.first()
    if bal is None:
        bal = InvStockBalance(
            item_id=item_id,
            store_id=store_id,
            location_id=location_id,
            batch_no=batch_no or "",
            serial_no=serial_no or "",
            expiry_date=expiry_date,
            qty=0,
            avg_cost=0,
        )
        db.add(bal)
        db.flush()
    return bal


def apply_delta(
    db: Session,
    *,
    item_id: int,
    store_id: int,
    location_id: int,
    batch_no: str,
    serial_no: str,
    expiry_date,
    delta_qty: float,
    in_cost: Optional[float],
    move_type: InvMoveType,
    document_no: Optional[str],
    source_doc_type: Optional[str],
    source_doc_id: Optional[int],
    created_by_id: Optional[int],
) -> float:
    """Apply a signed stock delta and append a ledger move.

    Returns the unit cost used for the move (inward -> supplied cost,
    outward -> current weighted-average cost). Raises ValueError on
    insufficient stock for outward moves.
    """

    serial_clean = (serial_no or "").strip()
    item = db.get(InvItem, item_id)
    is_serialized = bool(item and item.tracking_mode == "BY_SERIAL_NUMBER")

    if is_serialized:
        if not serial_clean:
            raise ValueError(f"Serial number is required for serial-tracked item '{item.name}'.")
        if abs(abs(delta_qty) - 1.0) > 1e-6:
            raise ValueError(
                f"Serial-tracked item '{item.name}' must have Qty = 1 per serial number (got {abs(delta_qty)})."
            )

    bal = _lock_balance(
        db, item_id, store_id, location_id, batch_no, serial_clean, expiry_date
    )

    if delta_qty >= 0:
        if is_serialized:
            serial_rec = (
                db.query(InvSerial)
                .filter(InvSerial.item_id == item_id, InvSerial.serial_no == serial_clean)
                .first()
            )
            if (
                move_type in (InvMoveType.RECEIPT, InvMoveType.ADJUSTMENT_IN)
                and serial_rec is not None
                and serial_rec.status == InvSerialStatus.IN_STOCK
            ):
                raise ValueError(
                    f"Serial number '{serial_clean}' for '{item.name}' is already in stock."
                )
        cost = float(in_cost or 0)
        new_qty = bal.qty + delta_qty
        if new_qty > 0:
            new_avg = (bal.qty * float(bal.avg_cost) + delta_qty * cost) / new_qty
        else:
            new_avg = cost
        bal.qty = new_qty
        bal.avg_cost = new_avg
        unit_cost = cost
    else:
        out_qty = -delta_qty
        if bal.qty + 1e-9 < out_qty:
            loc_msg = f" for serial '{serial_clean}'" if is_serialized else ""
            raise ValueError(
                f"Insufficient stock for item {item_id} at location {location_id}{loc_msg}: "
                f"available {bal.qty}, requested {out_qty}"
            )
        unit_cost = float(bal.avg_cost)
        bal.qty = bal.qty - out_qty

    if is_serialized:
        serial_rec = (
            db.query(InvSerial)
            .filter(InvSerial.item_id == item_id, InvSerial.serial_no == serial_clean)
            .first()
        )
        if serial_rec is None:
            serial_rec = InvSerial(item_id=item_id, serial_no=serial_clean)
            db.add(serial_rec)
        if delta_qty >= 0:
            serial_rec.status = InvSerialStatus.IN_STOCK
            serial_rec.store_id = store_id
            serial_rec.location_id = location_id
            serial_rec.complaint_id = None
            serial_rec.vehicle_id = None
        else:
            if move_type == InvMoveType.ISSUE:
                serial_rec.status = InvSerialStatus.ISSUED_TO_JOB
                serial_rec.store_id = None
                serial_rec.location_id = None
            elif move_type == InvMoveType.RETURN_OUT:
                serial_rec.status = InvSerialStatus.RETURNED_TO_SUPPLIER
                serial_rec.store_id = None
                serial_rec.location_id = None
            elif move_type == InvMoveType.ADJUSTMENT_OUT:
                serial_rec.status = InvSerialStatus.WRITTEN_OFF
                serial_rec.store_id = None
                serial_rec.location_id = None
            # TRANSFER_OUT keeps IN_STOCK until paired TRANSFER_IN updates store/location
        db.flush()

    total_cost = unit_cost * abs(delta_qty)
    move = InvStockMove(
        item_id=item_id,
        store_id=store_id,
        location_id=location_id,
        batch_no=batch_no or "",
        serial_no=serial_clean,
        expiry_date=expiry_date,
        move_type=move_type,
        qty=delta_qty,
        unit_cost=unit_cost,
        total_cost=total_cost,
        document_no=document_no,
        source_doc_type=source_doc_type,
        source_doc_id=source_doc_id,
        created_by_id=created_by_id,
        created_at=_now(),
    )
    db.add(move)
    db.flush()
    bal.updated_at = _now()
    return unit_cost


# ---------------------------------------------------------------------------
# Posting per document type
# ---------------------------------------------------------------------------
def post_goods_receipt(db: Session, gr: InvGoodsReceipt, user_id: Optional[int]) -> None:
    for line in gr.lines:
        apply_delta(
            db,
            item_id=line.item_id,
            store_id=line.store_id,
            location_id=line.location_id,
            batch_no=line.batch_no,
            serial_no=line.serial_no,
            expiry_date=line.expiry_date,
            delta_qty=line.qty,
            in_cost=float(line.unit_cost),
            move_type=InvMoveType.RECEIPT,
            document_no=gr.gr_number,
            source_doc_type="goods_receipt",
            source_doc_id=gr.id,
            created_by_id=user_id,
        )
        serial_clean = (line.serial_no or "").strip()
        if serial_clean and getattr(line, "bom_serials", None):
            serial_rec = (
                db.query(InvSerial)
                .filter(InvSerial.item_id == line.item_id, InvSerial.serial_no == serial_clean)
                .first()
            )
            if serial_rec is not None:
                # Replace with immutable snapshot from the approved GRN line
                serial_rec.bom_components.clear()
                db.flush()
                for bs in line.bom_serials:
                    serial_rec.bom_components.append(
                        InvSerialBomComponent(
                            bom_id=bs.bom_id,
                            bom_line_id=bs.bom_line_id,
                            bom_code=bs.bom_code,
                            bom_name=bs.bom_name,
                            bom_version=bs.bom_version,
                            part_number=bs.part_number,
                            product_name=bs.product_name,
                            uom=bs.uom,
                            unit_index=bs.unit_index,
                            serial_no=(bs.serial_no or "").strip() or None,
                            is_serial_mandatory=bs.is_serial_mandatory,
                        )
                    )
                db.flush()
        if line.po_line_id:
            from app.models.inventory import InvPurchaseOrderLine

            po_line_obj = db.get(InvPurchaseOrderLine, line.po_line_id)
            if po_line_obj is not None:
                po_line_obj.received_qty = float(po_line_obj.received_qty) + float(line.qty)
                db.add(po_line_obj)


def post_issue_lines(
    db: Session,
    issue: InvIssue,
    user_id: Optional[int],
    line_ids: Optional[list[int]] = None,
    store_id: Optional[int] = None,
    location_id: Optional[int] = None,
    serial_numbers: Optional[dict[int, list[str]]] = None,
) -> None:
    """Post stock + job cost for selected (or all) not-done issue lines.

    Lines without store/location default from the provided args. Only
    not-done lines are posted; each becomes done. Header is APPROVED when all
    lines are done.
    """

    from app.models.inventory import InvItem

    selected = set(line_ids) if line_ids is not None else None
    pending = [ln for ln in issue.lines if not ln.is_done]
    if selected is not None:
        pending = [ln for ln in pending if ln.id in selected]

    for line in pending:
        line_store = line.store_id if line.store_id is not None else store_id
        line_loc = line.location_id if line.location_id is not None else location_id
        if line_store is None or line_loc is None:
            raise ValueError("Store/location is required to mark a component done")

        item = db.get(InvItem, line.item_id)
        if item and item.tracking_mode == "BY_SERIAL_NUMBER":
            raw_serials = (serial_numbers or {}).get(line.id) or (
                [line.serial_no] if (line.serial_no or "").strip() else []
            )
            cleaned = [s.strip() for s in raw_serials if s and s.strip()]
            expected_qty = int(round(float(line.qty or 0)))
            if abs(float(line.qty or 0) - expected_qty) > 1e-6 or expected_qty <= 0:
                raise ValueError(f"Serial-tracked item '{item.name}' requires a whole-number quantity.")
            if len(cleaned) != expected_qty or len(set(cleaned)) != expected_qty:
                raise ValueError(
                    f"Select {expected_qty} unique serial number(s) for '{item.name}'."
                )
            costs = []
            for sn in cleaned:
                c = apply_delta(
                    db,
                    item_id=line.item_id,
                    store_id=line_store,
                    location_id=line_loc,
                    batch_no=line.batch_no,
                    serial_no=sn,
                    expiry_date=None,
                    delta_qty=-1,
                    in_cost=None,
                    move_type=InvMoveType.ISSUE,
                    document_no=issue.issue_number,
                    source_doc_type="issue",
                    source_doc_id=issue.id,
                    created_by_id=user_id,
                )
                costs.append(c)
                s_rec = (
                    db.query(InvSerial)
                    .filter(InvSerial.item_id == line.item_id, InvSerial.serial_no == sn)
                    .first()
                )
                if s_rec:
                    if issue.sales_quotation_id:
                        s_rec.status = InvSerialStatus.SOLD
                        s_rec.sales_order_id = issue.sales_quotation_id
                    else:
                        s_rec.complaint_id = issue.complaint_id
                        s_rec.vehicle_id = issue.vehicle_id
                if not issue.sales_quotation_id and issue.complaint_id:
                    from app.models.vehicle_service import VSComplaint, VSComponentHistory, VSVehicle, VSVehicleComponent

                    comp_obj = db.get(VSComplaint, issue.complaint_id)
                    target_vehicle_id = issue.vehicle_id or (comp_obj.vehicle_id if comp_obj else None)
                    veh_obj = db.get(VSVehicle, target_vehicle_id) if target_vehicle_id is not None else None
                    if target_vehicle_id is not None:
                        item_name_norm = (item.name or "").strip().lower()
                        item_ref_norm = (item.internal_reference or "").strip().lower()
                        existing_comps = (
                            db.query(VSVehicleComponent)
                            .filter(VSVehicleComponent.vehicle_id == target_vehicle_id)
                            .all()
                        )
                        matched_comp = next(
                            (
                                vc
                                for vc in existing_comps
                                if (vc.component_label or "").strip().lower() == item_name_norm
                                or (item_ref_norm and (vc.component_type or "").strip().lower() == item_ref_norm)
                            ),
                            None,
                        )
                        if matched_comp:
                            old_sn = matched_comp.serial_number or "N/A"
                            matched_comp.serial_number = sn[:100]
                            matched_comp.installed_date = issue.issue_date
                            matched_comp.is_active = True
                            db.flush()
                        else:
                            old_sn = "N/A"
                            matched_comp = VSVehicleComponent(
                                vehicle_id=target_vehicle_id,
                                component_type=((item.internal_reference or item.sku or "SPARE").strip())[:50],
                                component_label=(item.name or "Spare").strip()[:120],
                                serial_number=sn[:100],
                                installed_date=issue.issue_date,
                                is_active=True,
                            )
                            db.add(matched_comp)
                            db.flush()
                        db.add(
                            VSComponentHistory(
                                vehicle_component_id=matched_comp.id,
                                old_serial_number=old_sn,
                                new_serial_number=sn[:100],
                                replaced_date=issue.issue_date,
                                reason=f"Issued via {issue.issue_number}",
                                replaced_by_id=user_id,
                                complaint_id=issue.complaint_id,
                                item_id=item.id,
                                vehicle_id=target_vehicle_id,
                                component_name=(item.name or "Spare").strip()[:160],
                                work_order_no=comp_obj.complaint_no if comp_obj else None,
                                vehicle_number=veh_obj.vehicle_number if veh_obj else None,
                                quantity=1.0,
                            )
                        )
                        db.flush()
            unit_cost = sum(costs) / len(costs) if costs else 0.0
            line.serial_no = ", ".join(cleaned)
            if line.sales_quotation_line_id:
                from app.models.sales import SalesQuotationLine

                sq_line = db.get(SalesQuotationLine, line.sales_quotation_line_id)
                if sq_line:
                    sq_line.serial_numbers = line.serial_no
                    db.add(sq_line)
                    db.flush()
        else:
            unit_cost = apply_delta(
                db,
                item_id=line.item_id,
                store_id=line_store,
                location_id=line_loc,
                batch_no=line.batch_no,
                serial_no=line.serial_no,
                expiry_date=None,
                delta_qty=-line.qty,
                in_cost=None,
                move_type=InvMoveType.ISSUE,
                document_no=issue.issue_number,
                source_doc_type="issue",
                source_doc_id=issue.id,
                created_by_id=user_id,
            )
            if not issue.sales_quotation_id and issue.complaint_id and item is not None:
                from app.models.vehicle_service import VSComplaint, VSComponentHistory, VSVehicle, VSVehicleComponent

                comp_obj = db.get(VSComplaint, issue.complaint_id)
                target_vehicle_id = issue.vehicle_id or (comp_obj.vehicle_id if comp_obj else None)
                veh_obj = db.get(VSVehicle, target_vehicle_id) if target_vehicle_id is not None else None
                if target_vehicle_id is not None:
                    item_name_norm = (item.name or "").strip().lower()
                    item_ref_norm = (item.internal_reference or "").strip().lower()
                    existing_comps = (
                        db.query(VSVehicleComponent)
                        .filter(VSVehicleComponent.vehicle_id == target_vehicle_id)
                        .all()
                    )
                    matched_comp = next(
                        (
                            vc
                            for vc in existing_comps
                            if (vc.component_label or "").strip().lower() == item_name_norm
                            or (item_ref_norm and (vc.component_type or "").strip().lower() == item_ref_norm)
                        ),
                        None,
                    )
                    if not matched_comp:
                        matched_comp = VSVehicleComponent(
                            vehicle_id=target_vehicle_id,
                            component_type=((item.internal_reference or item.sku or "SPARE").strip())[:50],
                            component_label=(item.name or "Spare").strip()[:120],
                            serial_number="N/A",
                            installed_date=issue.issue_date,
                            is_active=True,
                        )
                        db.add(matched_comp)
                        db.flush()
                    db.add(
                        VSComponentHistory(
                            vehicle_component_id=matched_comp.id,
                            old_serial_number="N/A",
                            new_serial_number="N/A",
                            replaced_date=issue.issue_date,
                            reason=f"Issued via {issue.issue_number}",
                            replaced_by_id=user_id,
                            complaint_id=issue.complaint_id,
                            item_id=item.id,
                            vehicle_id=target_vehicle_id,
                            component_name=(item.name or "Spare").strip()[:160],
                            work_order_no=comp_obj.complaint_no if comp_obj else None,
                            vehicle_number=veh_obj.vehicle_number if veh_obj else None,
                            quantity=float(line.qty or 1.0),
                        )
                    )
                    db.flush()
        line.store_id = line_store
        line.location_id = line_loc
        line.unit_cost = unit_cost
        line.is_done = True
        line.done_at = _now()
        line.done_by_id = user_id
        db.add(line)

        if issue.complaint_id is not None:
            # Release any matching Stage 8 VIN stock reservation without altering stock move ledger
            from app.models.vs_breakdown_workflow import VSPartReservation

            reservations = (
                db.query(VSPartReservation)
                .filter(
                    VSPartReservation.complaint_id == issue.complaint_id,
                    VSPartReservation.inv_item_id == line.item_id,
                    VSPartReservation.status == "RESERVED",
                    VSPartReservation.qty_reserved > 0,
                )
                .order_by(VSPartReservation.id.asc())
                .all()
            )
            remaining_to_release = float(line.qty or 0)
            for res in reservations:
                if remaining_to_release <= 0:
                    break
                rel_qty = min(float(res.qty_reserved or 0), remaining_to_release)
                if rel_qty <= 0:
                    continue
                res_bal = _lock_balance(
                    db,
                    line.item_id,
                    res.store_id or line_store,
                    res.location_id or line_loc,
                    line.batch_no,
                    line.serial_no,
                    None,
                )
                res_bal.reserved_qty = max(0.0, float(res_bal.reserved_qty or 0) - rel_qty)
                res.qty_reserved = max(0.0, float(res.qty_reserved or 0) - rel_qty)
                res.inv_issue_id = issue.id
                if res.qty_reserved <= 1e-9:
                    res.status = "ISSUED"
                remaining_to_release -= rel_qty
                db.add(res)

    if issue.lines and all(ln.is_done for ln in issue.lines):
        issue.status = InvDocStatus.APPROVED
        issue.approved_by_id = user_id
        issue.approved_at = _now()
        db.add(issue)
        if issue.sales_quotation_id:
            from app.models.sales import SalesQuotation

            sq = db.get(SalesQuotation, issue.sales_quotation_id)
            if sq:
                sq.stock_deducted = True
                db.add(sq)
                db.flush()


def post_issue(db: Session, issue: InvIssue, user_id: Optional[int]) -> None:
    post_issue_lines(db, issue, user_id)


def post_transfer(db: Session, transfer: InvTransfer, user_id: Optional[int]) -> None:
    for line in transfer.lines:
        apply_delta(
            db,
            item_id=line.item_id,
            store_id=transfer.from_store_id,
            location_id=line.from_location_id,
            batch_no=line.batch_no,
            serial_no=line.serial_no,
            expiry_date=line.expiry_date,
            delta_qty=-line.qty,
            in_cost=None,
            move_type=InvMoveType.TRANSFER_OUT,
            document_no=transfer.transfer_number,
            source_doc_type="transfer",
            source_doc_id=transfer.id,
            created_by_id=user_id,
        )
        # unit cost for the transfer-in mirrors the transfer-out average
        apply_delta(
            db,
            item_id=line.item_id,
            store_id=transfer.to_store_id,
            location_id=line.to_location_id,
            batch_no=line.batch_no,
            serial_no=line.serial_no,
            expiry_date=line.expiry_date,
            delta_qty=line.qty,
            in_cost=_transfer_in_cost(db, transfer, line),
            move_type=InvMoveType.TRANSFER_IN,
            document_no=transfer.transfer_number,
            source_doc_type="transfer",
            source_doc_id=transfer.id,
            created_by_id=user_id,
        )


def _transfer_in_cost(db: Session, transfer: InvTransfer, line) -> float:
    """Find the unit cost recorded on the matching TRANSFER_OUT move."""

    move = (
        db.query(InvStockMove)
        .filter(
            InvStockMove.source_doc_type == "transfer",
            InvStockMove.source_doc_id == transfer.id,
            InvStockMove.item_id == line.item_id,
            InvStockMove.move_type == InvMoveType.TRANSFER_OUT,
        )
        .order_by(InvStockMove.id.desc())
        .first()
    )
    return float(move.unit_cost) if move else 0.0


def post_return(db: Session, ret: InvReturn, user_id: Optional[int]) -> None:
    for line in ret.lines:
        if ret.return_type == InvReturnType.FROM_JOB:
            delta = line.qty
            move_type = InvMoveType.RETURN_IN
            in_cost: Optional[float] = float(line.unit_cost)
        else:  # TO_SUPPLIER
            delta = -line.qty
            move_type = InvMoveType.RETURN_OUT
            in_cost = None
        apply_delta(
            db,
            item_id=line.item_id,
            store_id=line.store_id,
            location_id=line.location_id,
            batch_no=line.batch_no,
            serial_no=line.serial_no,
            expiry_date=None,
            delta_qty=delta,
            in_cost=in_cost,
            move_type=move_type,
            document_no=ret.return_number,
            source_doc_type="return",
            source_doc_id=ret.id,
            created_by_id=user_id,
        )


def post_adjustment(db: Session, adj: InvAdjustment, user_id: Optional[int]) -> None:
    for line in adj.lines:
        # COUNT/OTHER may be positive (gain) or negative (loss); DAMAGE/WRITE_OFF
        # are always losses.
        delta = line.qty
        if delta == 0:
            continue
        move_type = InvMoveType.ADJUSTMENT_IN if delta > 0 else InvMoveType.ADJUSTMENT_OUT
        apply_delta(
            db,
            item_id=line.item_id,
            store_id=line.store_id,
            location_id=line.location_id,
            batch_no=line.batch_no,
            serial_no=line.serial_no,
            expiry_date=None,
            delta_qty=delta,
            in_cost=float(line.unit_cost) if delta > 0 else None,
            move_type=move_type,
            document_no=adj.adj_number,
            source_doc_type="adjustment",
            source_doc_id=adj.id,
            created_by_id=user_id,
        )


# ---------------------------------------------------------------------------
# Read helpers
# ---------------------------------------------------------------------------
def available_qty_by_item(db: Session) -> dict[int, float]:
    rows = db.query(
        InvStockBalance.item_id, InvStockBalance.qty
    ).all()
    result: dict[int, float] = {}
    for item_id, qty in rows:
        result[item_id] = result.get(item_id, 0.0) + float(qty or 0)
    return result


def stock_value(db: Session) -> float:
    rows = db.query(InvStockBalance.qty, InvStockBalance.avg_cost).all()
    return sum(float(qty or 0) * float(cost or 0) for qty, cost in rows)