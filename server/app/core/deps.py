from collections.abc import Callable
from typing import Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.security import decode_token
from app.db.session import get_db
from app.models import Application, ApplicationStatus, User, UserRole
from app.models.user import UserStatus

bearer_scheme = HTTPBearer(auto_error=False)

LEAD_STAGE_KEYS: tuple[str, ...] = (
    "new",
    "lead",
    "leads",
    "contacted",
    "interested",
    "not_interested",
    "not-interested",
    "qualified",
    "ready_to_convert",
    "ready-to-convert",
)


def is_lead_application(app: Application, db: Session | None = None) -> bool:
    """Return True when an Application record belongs to the Leads pipeline."""
    if app.status == ApplicationStatus.LEAD:
        return True
    stage_key = (getattr(app, "stage_key", None) or "").lower().strip()
    if stage_key in LEAD_STAGE_KEYS:
        return True
    if db is not None and stage_key:
        from sqlalchemy import func
        from app.models.enums import StageModule
        from app.models.pipeline_stage import PipelineStage

        matched = (
            db.query(PipelineStage.id)
            .filter(
                func.lower(PipelineStage.key) == stage_key,
                PipelineStage.module == StageModule.LEAD,
            )
            .first()
        )
        if matched:
            return True
    return False


def active_opportunity_filter():
    """SQLAlchemy filter matching non-archived, active (non-lead, non-lost) Opportunity rows."""
    return (
        (Application.is_archived == False)
        & (Application.status != ApplicationStatus.LEAD)
        & (Application.status != ApplicationStatus.REJECTED)
        & (~func.lower(func.coalesce(Application.stage_key, "")).in_(LEAD_STAGE_KEYS + ("lost", "rejected")))
        & ((Application.lost_reason.is_(None)) | (Application.lost_reason == ""))
    )


def is_active_opportunity_record(app: Application, db: Session | None = None) -> bool:
    """Return True when an Application record is an active, non-lead, non-lost Opportunity."""
    if is_lead_application(app, db):
        return False
    if getattr(app, "is_archived", False):
        return False
    if app.status == ApplicationStatus.REJECTED:
        return False
    stage_key = (getattr(app, "stage_key", None) or "").lower().strip()
    if stage_key in ("lost", "rejected"):
        return False
    if (getattr(app, "lost_reason", None) or "").strip():
        return False
    return True


def get_financier_company_scope(db: Session | None, user: User) -> int | None:
    """Return assigned finance_company_id when a non-admin user is restricted to a single Financier."""
    fin_id = getattr(user, "finance_company_id", None)
    if not fin_id:
        return None
    if db is not None:
        from app.services.rbac_service import get_user_active_roles

        active_roles = get_user_active_roles(db, user)
        active_role_codes = {r.code.lower() for r in active_roles if r and r.code}
        if any(c in ("super_admin", "admin") for c in active_role_codes):
            return None
        if not active_role_codes and user.role == UserRole.ADMIN:
            return None
    elif user.role == UserRole.ADMIN:
        return None
    return int(fin_id)


def get_application_resource(app: Application, db: Session | None = None) -> str:
    """Map an Application record to its RBAC resource code (leads, opportunities, or customers)."""
    if is_lead_application(app, db):
        return "leads"
    stage_key = (getattr(app, "stage_key", None) or "").lower().strip()
    if (
        getattr(app, "is_archived", False)
        or app.status in (ApplicationStatus.COMPLETED, ApplicationStatus.REJECTED)
        or stage_key in ("won", "lost", "archived")
    ):
        return "customers"
    return "opportunities"


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated"
        )
    try:
        payload = decode_token(credentials.credentials, expected_type="access")
    except (jwt.PyJWTError, Exception):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token"
        ) from None

    sub = payload.get("sub")
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token payload"
        )

    try:
        user_id = int(sub)
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject"
        )

    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    if user.status != UserStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Account is inactive or locked"
        )

    return user


def require_roles(*roles: Any) -> Callable:
    flat_roles: list[Any] = []
    for r in roles:
        if isinstance(r, (list, tuple, set)):
            flat_roles.extend(r)
        else:
            flat_roles.append(r)

    def dependency(
        db: Session = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> User:
        if user.role in flat_roles or user.role == UserRole.ADMIN:
            return user

        from app.services.rbac_service import get_user_active_roles
        active_roles = get_user_active_roles(db, user)
        role_codes = {r.code.lower() for r in active_roles if r and r.code}

        if "super_admin" in role_codes or "admin" in role_codes:
            return user

        target_codes = {r.value.lower() if hasattr(r, "value") else str(r).lower() for r in flat_roles}
        if role_codes.intersection(target_codes):
            return user

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to perform this action",
        )

    return dependency


def require_permission(action: str, resource: str) -> Callable:
    """Dependency that evaluates dynamic RBAC permission."""
    from app.services.rbac_service import can_user

    def dependency(
        db: Session = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> User:
        if not can_user(db, user, action, resource):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Permission denied: require {resource}:{action}",
            )
        return user

    return dependency


def can_access_application(user: User, app: Application, db: Session | None = None) -> bool:
    """Check if user can access a specific application based on RBAC permissions, data scope, and Financier binding."""
    financier_id = get_financier_company_scope(db, user)
    if financier_id is not None:
        if app.finance_company_id != financier_id or not is_active_opportunity_record(app, db):
            return False
        if db is not None:
            from app.services.rbac_service import can_user, get_user_active_roles

            active_roles = get_user_active_roles(db, user)
            active_role_codes = {r.code.lower() for r in active_roles if r and r.code}
            if can_user(db, user, "view", "opportunities") or can_user(db, user, "edit", "opportunities"):
                return True
            if "finance_officer" in active_role_codes or (not active_role_codes and user.role == UserRole.FINANCE_OFFICER):
                return True
            return False
        return True

    if db is not None:
        from app.services.rbac_service import can_user, get_user_active_roles

        active_roles = get_user_active_roles(db, user)
        active_role_codes = {r.code.lower() for r in active_roles if r and r.code}
        if any(c in ("super_admin", "admin", "sales_manager") for c in active_role_codes):
            return True
        if not active_role_codes and user.role == UserRole.ADMIN:
            return True

        resource = get_application_resource(app, db)
        if can_user(db, user, "view", resource, app) or can_user(db, user, "edit", resource, app):
            return True

        # Stage-specific fallback for finance/delivery roles when accessing stage records
        if "finance_officer" in active_role_codes or (not active_role_codes and user.role == UserRole.FINANCE_OFFICER):
            return app.status in {
                ApplicationStatus.FINANCE,
                ApplicationStatus.QUERY,
                ApplicationStatus.SANCTIONED,
            }
        if "delivery_team" in active_role_codes or (not active_role_codes and user.role == UserRole.DELIVERY_TEAM):
            return app.status in {
                ApplicationStatus.DELIVERY,
                ApplicationStatus.DISBURSEMENT,
                ApplicationStatus.COMPLETED,
            }
        return False

    # Fallback when called without a DB session
    if user.role == UserRole.ADMIN:
        return True
    if user.role == UserRole.SALES_EXECUTIVE:
        return is_lead_application(app) or app.assigned_to is None or app.assigned_to == user.id
    if user.role == UserRole.FINANCE_OFFICER:
        return app.status in {
            ApplicationStatus.FINANCE,
            ApplicationStatus.QUERY,
            ApplicationStatus.SANCTIONED,
        }
    if user.role == UserRole.DELIVERY_TEAM:
        return app.status in {
            ApplicationStatus.DELIVERY,
            ApplicationStatus.DISBURSEMENT,
            ApplicationStatus.COMPLETED,
        }
    return False


def require_application_access(
    app_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Application:
    """Load an application from the route path and enforce object-level access."""
    app = db.get(Application, app_id)
    if not app:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Application not found"
        )
    if not can_access_application(user, app, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to access this application",
        )
    return app
