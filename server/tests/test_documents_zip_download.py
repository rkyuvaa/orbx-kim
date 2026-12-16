import base64
import io
import zipfile

from app.core.security import hash_password
from app.db.seed_rbac import seed_rbac_data
from app.models.application import Application, ApplicationStatus
from app.models.crm_tab import CrmTab
from app.models.crm_tab_field import CrmTabField
from app.models.enums import UserRole
from app.models.finance_company import FinanceCompany
from app.models.user import User, UserStatus
from tests.conftest import DEFAULT_PASSWORD, auth_headers, login


def test_download_all_documents_zip_includes_custom_fields_and_respects_isolation(seeded_client, db):
    """Verify ZIP archive includes all uploaded files (including dynamically added custom file fields), names the ZIP after customer_name, and enforces Financier isolation."""
    seed_rbac_data(db)

    admin_token = login(seeded_client, "admin@kim.com", DEFAULT_PASSWORD)
    admin_headers = auth_headers(admin_token)

    fc_a = FinanceCompany(name="Zip Finance A")
    fc_b = FinanceCompany(name="Zip Finance B")
    db.add_all([fc_a, fc_b])
    db.flush()

    user_a = User(
        email="zip.fin.a@kim.com",
        username="zip_fin_a",
        password_hash=hash_password(DEFAULT_PASSWORD),
        full_name="Zip Financier A",
        role=UserRole.FINANCE_OFFICER,
        status=UserStatus.ACTIVE,
        finance_company_id=fc_a.id,
    )
    user_b = User(
        email="zip.fin.b@kim.com",
        username="zip_fin_b",
        password_hash=hash_password(DEFAULT_PASSWORD),
        full_name="Zip Financier B",
        role=UserRole.FINANCE_OFFICER,
        status=UserStatus.ACTIVE,
        finance_company_id=fc_b.id,
    )
    db.add_all([user_a, user_b])

    tab_docs = CrmTab(name="Documents & Finance", code="documents__finance", module_id="crm", display_order=1, is_active=True)
    tab_veh = CrmTab(name="Vehicle Documents", code="vehicle_documents", module_id="crm", display_order=2, is_active=True)
    db.add_all([tab_docs, tab_veh])
    db.flush()

    f_aadhaar = CrmTabField(tab_id=tab_docs.id, name="aadhaar", label="Adhaar Card", field_type="file", display_order=1)
    f_pan = CrmTabField(tab_id=tab_docs.id, name="pan", label="PAN Card", field_type="file", display_order=2)
    f_custom = CrmTabField(tab_id=tab_docs.id, name="custom_bank_stmt", label="Custom Bank Statement", field_type="file", display_order=3)
    f_rc = CrmTabField(tab_id=tab_veh.id, name="rc", label="RC Copy", field_type="file", display_order=1)
    db.add_all([f_aadhaar, f_pan, f_custom, f_rc])

    app = Application(
        app_no="APP-9101",
        customer_name="Arjun Kumar / Test",
        customer_phone="9988776655",
        vehicle="Test Model",
        status=ApplicationStatus.APPLICATION,
        stage_key="applications",
        finance_company_id=fc_a.id,
    )
    db.add(app)
    db.commit()

    # Empty state returns 404 before uploads
    empty_resp = seeded_client.get(f"/api/v1/applications/{app.id}/documents/download-zip", headers=admin_headers)
    assert empty_resp.status_code == 404

    aadhaar_bytes = b"%PDF-1.4 fake aadhaar content"
    pan_bytes = b"\x89PNG\r\n\x1a\nfake pan png"
    custom_bytes = b"CUSTOM STATEMENT CONTENT 12345"
    rc_bytes = b"RC DOCUMENT CONTENT"

    def _data_url(mime: str, raw: bytes) -> str:
        return f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"

    save_resp = seeded_client.post(
        f"/api/v1/applications/{app.id}/custom-fields",
        json=[
            {
                "field_id": f_aadhaar.id,
                "value": "aadhaar.pdf",
                "file_metadata": {
                    "file_name": "aadhaar.pdf",
                    "file_path": _data_url("application/pdf", aadhaar_bytes),
                    "file_size": len(aadhaar_bytes),
                    "mime_type": "application/pdf",
                },
            },
            {
                "field_id": f_pan.id,
                "value": "pan.png",
                "file_metadata": {
                    "file_name": "pan.png",
                    "file_path": _data_url("image/png", pan_bytes),
                    "file_size": len(pan_bytes),
                    "mime_type": "image/png",
                },
            },
            {
                "field_id": f_custom.id,
                "value": "stmt.pdf",
                "file_metadata": {
                    "file_name": "stmt.pdf",
                    "file_path": _data_url("application/pdf", custom_bytes),
                    "file_size": len(custom_bytes),
                    "mime_type": "application/pdf",
                },
            },
            {
                "field_id": f_rc.id,
                "value": "rc.pdf",
                "file_metadata": {
                    "file_name": "rc.pdf",
                    "file_path": _data_url("application/pdf", rc_bytes),
                    "file_size": len(rc_bytes),
                    "mime_type": "application/pdf",
                },
            },
        ],
        headers=admin_headers,
    )
    assert save_resp.status_code == 200, save_resp.text

    # Download ZIP as admin
    zip_resp = seeded_client.get(f"/api/v1/applications/{app.id}/documents/download-zip", headers=admin_headers)
    assert zip_resp.status_code == 200
    assert zip_resp.headers["content-type"] == "application/zip"
    assert "Arjun Kumar _ Test.zip" in zip_resp.headers["content-disposition"]

    with zipfile.ZipFile(io.BytesIO(zip_resp.content), "r") as zf:
        names = zf.namelist()
        assert "Adhaar Card - aadhaar.pdf" in names
        assert "PAN Card - pan.png" in names
        assert "Custom Bank Statement - stmt.pdf" in names
        assert "RC Copy - rc.pdf" in names
        assert zf.read("Adhaar Card - aadhaar.pdf") == aadhaar_bytes
        assert zf.read("PAN Card - pan.png") == pan_bytes
        assert zf.read("Custom Bank Statement - stmt.pdf") == custom_bytes
        assert zf.read("RC Copy - rc.pdf") == rc_bytes

    # Financier User A can download their own company's ZIP; Financier User B gets 403
    tok_a = login(seeded_client, "zip.fin.a@kim.com", DEFAULT_PASSWORD)
    tok_b = login(seeded_client, "zip.fin.b@kim.com", DEFAULT_PASSWORD)
    assert (
        seeded_client.get(
            f"/api/v1/applications/{app.id}/documents/download-zip",
            headers=auth_headers(tok_a),
        ).status_code
        == 200
    )
    assert (
        seeded_client.get(
            f"/api/v1/applications/{app.id}/documents/download-zip",
            headers=auth_headers(tok_b),
        ).status_code
        == 403
    )
