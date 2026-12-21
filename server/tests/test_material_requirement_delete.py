"""Tests for persisting Material / IT requirement deletion."""
import hashlib
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.models import AppDataDocument, RequirementApprovalToken, User, UserRole
from app.models.rbac import Role, UserRole as RbacUserRole

DEFAULT_PASSWORD = "testpass123"
REQUIREMENT_ITEMS_KEY = "crm_requirements_items_data"


def _make_user(db: Session, email: str, role: UserRole, name: str = "Test User") -> User:
    user = User(
        email=email,
        full_name=name,
        role=role,
        password_hash=hash_password(DEFAULT_PASSWORD),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _assign_rbac_role(db: Session, user: User, role_code: str) -> None:
    role = db.query(Role).filter(Role.code == role_code).first()
    if role is None:
        role = Role(code=role_code, name=role_code.replace("_", " ").title(), is_system=True)
        db.add(role)
        db.flush()
    db.add(RbacUserRole(user_id=user.id, role_id=role.id))
    db.commit()


def _login_headers(client: TestClient, email: str) -> dict:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": DEFAULT_PASSWORD})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def _seed_requirements(db: Session, items: list[dict]) -> AppDataDocument:
    record = db.query(AppDataDocument).filter(AppDataDocument.key == REQUIREMENT_ITEMS_KEY).first()
    if record:
        record.value = items
        record.revision = record.revision + 1
    else:
        record = AppDataDocument(key=REQUIREMENT_ITEMS_KEY, value=items, revision=1)
        db.add(record)
    db.commit()
    db.refresh(record)
    return record


def test_super_admin_delete_material_requirement_persists_and_revokes_tokens(
    client: TestClient, db: Session
):
    admin = _make_user(db, "admin_del@kim.com", UserRole.ADMIN, "Admin User")
    _assign_rbac_role(db, admin, "super_admin")

    _seed_requirements(
        db,
        [
            {"id": "REQ-MAT-1", "type": "MATERIAL", "request_no": "MAT/2026/001", "status": "SUBMITTED"},
            {"id": "REQ-MAT-2", "type": "MATERIAL", "request_no": "MAT/2026/002", "status": "APPROVED"},
        ],
    )

    token_rec = RequirementApprovalToken(
        token_hash=hashlib.sha256(b"dummy-token-1").hexdigest(),
        requirement_id="REQ-MAT-1",
        request_no="MAT/2026/001",
        requirement_type="MATERIAL",
        approver_name="Approver",
        approver_email="approver@kim.com",
        expires_at=datetime.now(timezone.utc) + timedelta(days=2),
        status="PENDING",
    )
    db.add(token_rec)
    db.commit()

    headers = _login_headers(client, "admin_del@kim.com")
    resp = client.delete("/api/v1/material-requirements/items/REQ-MAT-1", headers=headers)
    assert resp.status_code == 200, resp.text
    assert resp.json()["ok"] is True

    # Verify DB persistence via app-data GET (survives reload/refetch)
    get_resp = client.get(f"/api/v1/app-data/{REQUIREMENT_ITEMS_KEY}", headers=headers)
    assert get_resp.status_code == 200, get_resp.text
    remaining = get_resp.json()["value"]
    assert [r["id"] for r in remaining] == ["REQ-MAT-2"]

    # Pending approval token should be revoked
    db.refresh(token_rec)
    assert token_rec.status == "REVOKED"
    assert token_rec.decision_reason == "Requirement deleted"


def test_unauthorized_user_cannot_delete_requirement(client: TestClient, db: Session):
    _make_user(db, "staff_nodel@kim.com", UserRole.SALES_EXECUTIVE, "Staff User")
    _seed_requirements(
        db,
        [{"id": "REQ-MAT-10", "type": "MATERIAL", "request_no": "MAT/2026/010", "status": "DRAFT"}],
    )

    headers = _login_headers(client, "staff_nodel@kim.com")
    resp = client.delete("/api/v1/material-requirements/items/REQ-MAT-10", headers=headers)
    assert resp.status_code == 403, resp.text

    get_resp = client.get(f"/api/v1/app-data/{REQUIREMENT_ITEMS_KEY}", headers=headers)
    assert [r["id"] for r in get_resp.json()["value"]] == ["REQ-MAT-10"]


def test_delete_missing_requirement_returns_404(client: TestClient, db: Session):
    admin = _make_user(db, "admin_404@kim.com", UserRole.ADMIN, "Admin User")
    _assign_rbac_role(db, admin, "super_admin")
    _seed_requirements(db, [])

    headers = _login_headers(client, "admin_404@kim.com")
    resp = client.delete("/api/v1/material-requirements/items/REQ-MAT-999", headers=headers)
    assert resp.status_code == 404, resp.text
