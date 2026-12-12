from datetime import date, timedelta

from app.core.security import create_access_token
from app.models import (
    FinanceCompany,
    InvBin,
    InvItem,
    InvLocation,
    InvStockBalance,
    InvStockMove,
    InvStore,
    InvTaxRate,
    InvUnit,
    UserRole,
)
from tests.conftest import make_user


def _auth_headers(user) -> dict[str, str]:
    token = create_access_token(str(user.id), user.role.value)
    return {"Authorization": f"Bearer {token}"}


def test_sales_template_and_quotation_full_flow(client, db):
    admin = make_user("salesadmin@test.com", UserRole.ADMIN, "Sales Admin")
    db.add(admin)
    db.flush()

    fc = FinanceCompany(name="HDFC Bank")
    unit = InvUnit(name="Nos", code="NOS")
    tax = InvTaxRate(name="GST 18%", rate=18.0)
    store = InvStore(name="Main Store", code="MAIN")
    db.add_all([fc, unit, tax, store])
    db.flush()

    loc = InvLocation(store_id=store.id, name="Default Loc", code="DEF", is_default=True)
    db.add(loc)
    db.flush()

    bin_obj = InvBin(location_id=loc.id, name="Bin A", code="BINA", is_default=True)
    item = InvItem(
        sku="EV-KIT-01",
        name="EV Conversion Kit",
        unit_id=unit.id,
        tax_rate_id=tax.id,
        sales_price=50000.0,
        sales_tax_pct=18.0,
    )
    db.add_all([bin_obj, item])
    db.flush()

    bal = InvStockBalance(
        item_id=item.id,
        store_id=store.id,
        location_id=loc.id,
        bin_id=bin_obj.id,
        qty=10.0,
        avg_cost=35000.0,
    )
    db.add(bal)
    db.commit()

    headers = _auth_headers(admin)

    # 1. Create a combo template
    tmpl_resp = client.post(
        "/api/v1/sales/templates",
        json={
            "name": "Standard EV Combo",
            "description": "EV Kit + Installation",
            "lines": [
                {
                    "item_id": item.id,
                    "product_name": item.name,
                    "qty": 2,
                    "unit_id": unit.id,
                    "unit_price": 50000.0,
                    "tax_rate_id": tax.id,
                    "tax_pct": 18.0,
                }
            ],
        },
        headers=headers,
    )
    assert tmpl_resp.status_code == 201, tmpl_resp.text
    tmpl = tmpl_resp.json()
    assert tmpl["name"] == "Standard EV Combo"
    assert len(tmpl["lines"]) == 1

    # 2. Create a Sales Quotation with all fields (omitting expiry_date to verify +5 days default)
    q_date = date(2026, 12, 12)
    q_resp = client.post(
        "/api/v1/sales/quotations",
        json={
            "customer_name": "Ramesh Kumar",
            "customer_address": "12 MG Road",
            "city": "Bengaluru",
            "pin_code": "560001",
            "customer_phone": "9876543210",
            "template_id": tmpl["id"],
            "quote_date": q_date.isoformat(),
            "finance_company_id": fc.id,
            "vehicle_number": "KA01AB1234",
            "chassis_number": "CHASSIS998877",
            "do_number": "DO-2026-001",
            "down_payment": 18000.0,
            "lines": [
                {
                    "item_id": item.id,
                    "product_name": item.name,
                    "qty": 2,
                    "unit_id": unit.id,
                    "unit_price": 50000.0,
                    "tax_rate_id": tax.id,
                    "tax_pct": 18.0,
                }
            ],
        },
        headers=headers,
    )
    assert q_resp.status_code == 201, q_resp.text
    q_data = q_resp.json()
    assert q_data["quote_no"] == "SQ-0001"
    assert q_data["expiry_date"] == (q_date + timedelta(days=5)).isoformat()
    assert q_data["finance_company_name"] == "HDFC Bank"
    assert q_data["subtotal"] == 100000.0
    assert q_data["tax_total"] == 18000.0
    assert q_data["grand_total"] == 118000.0
    assert q_data["balance_by_finance"] == 100000.0
    assert q_data["stock_deducted"] is False

    # 3. Read back from DB via GET
    get_resp = client.get(f"/api/v1/sales/quotations/{q_data['id']}", headers=headers)
    assert get_resp.status_code == 200
    assert get_resp.json()["chassis_number"] == "CHASSIS998877"

    # 4. Update in DRAFT
    upd_resp = client.patch(
        f"/api/v1/sales/quotations/{q_data['id']}",
        json={"down_payment": 28000.0},
        headers=headers,
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["balance_by_finance"] == 90000.0

    # 5. Confirm Sales Order -> deducts stock (qty 2 from 10 => 8)
    conf_resp = client.post(
        f"/api/v1/sales/quotations/{q_data['id']}/status",
        json={"status": "CONFIRMED"},
        headers=headers,
    )
    assert conf_resp.status_code == 200, conf_resp.text
    assert conf_resp.json()["status"] == "CONFIRMED"
    assert conf_resp.json()["stock_deducted"] is True

    db.refresh(bal)
    assert bal.qty == 8.0
    moves = db.query(InvStockMove).filter(InvStockMove.document_no == "SQ-0001").all()
    assert len(moves) == 1
    assert moves[0].qty == -2.0

    # 6. Confirmed quotation cannot be edited or deleted
    assert client.patch(
        f"/api/v1/sales/quotations/{q_data['id']}",
        json={"city": "Mysuru"},
        headers=headers,
    ).status_code == 400
    assert client.delete(f"/api/v1/sales/quotations/{q_data['id']}", headers=headers).status_code == 400


def test_confirm_quotation_insufficient_stock_returns_400(client, db):
    admin = make_user("salesstock@test.com", UserRole.ADMIN, "Sales Admin")
    db.add(admin)
    db.flush()

    unit = InvUnit(name="Nos", code="NOS")
    store = InvStore(name="Main Store", code="MAIN")
    db.add_all([unit, store])
    db.flush()

    loc = InvLocation(store_id=store.id, name="Default Loc", code="DEF", is_default=True)
    db.add(loc)
    db.flush()

    bin_obj = InvBin(location_id=loc.id, name="Bin A", code="BINA", is_default=True)
    item = InvItem(sku="EV-KIT-02", name="EV Kit Out of Stock", unit_id=unit.id, sales_price=1000.0)
    db.add_all([bin_obj, item])
    db.commit()

    headers = _auth_headers(admin)
    q_resp = client.post(
        "/api/v1/sales/quotations",
        json={
            "customer_name": "Test Customer",
            "lines": [{"item_id": item.id, "product_name": item.name, "qty": 1, "unit_price": 1000.0}],
        },
        headers=headers,
    )
    assert q_resp.status_code == 201
    q_id = q_resp.json()["id"]

    conf_resp = client.post(
        f"/api/v1/sales/quotations/{q_id}/status",
        json={"status": "CONFIRMED"},
        headers=headers,
    )
    assert conf_resp.status_code == 400
    assert "Insufficient stock" in conf_resp.json()["detail"]
