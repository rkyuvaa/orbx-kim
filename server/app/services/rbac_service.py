import json
from typing import Any
from fastapi import Request
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.rbac import (
    Action,
    AuditActionType,
    AuditLog,
    DepartmentUser,
    Module,
    Permission,
    PermissionStatus,
    Resource,
    Role,
    RoleDataScope,
    RoleFieldPermission,
    RolePermission,
    UserPermission,
    UserRole as RbacUserRole,
    DataScopeType,
    FieldPermissionType,
)
from app.models.user import User, UserStatus
from app.models.enums import UserRole
from app.schemas.rbac import EffectiveAccessSummary, EffectivePermissionItem


def log_audit_event(
    db: Session,
    action_type: AuditActionType,
    user_id: int | None = None,
    module: str | None = None,
    resource: str | None = None,
    record_id: str | None = None,
    previous_value: Any | None = None,
    new_value: Any | None = None,
    req: Request | None = None,
    success: bool = True,
    error_message: str | None = None,
) -> AuditLog:
    """Record a security or access audit log entry."""
    ip_addr = None
    user_agent = None
    if req:
        ip_addr = req.client.host if req.client else None
        user_agent = req.headers.get("user-agent")

    prev_str = json.dumps(previous_value, default=str) if isinstance(previous_value, (dict, list)) else (str(previous_value) if previous_value is not None else None)
    new_str = json.dumps(new_value, default=str) if isinstance(new_value, (dict, list)) else (str(new_value) if new_value is not None else None)

    audit_entry = AuditLog(
        user_id=user_id,
        action_type=action_type,
        module=module,
        resource=resource,
        record_id=str(record_id) if record_id is not None else None,
        previous_value=prev_str,
        new_value=new_str,
        ip_address=ip_addr,
        user_agent=user_agent,
        success=success,
        error_message=error_message,
    )
    db.add(audit_entry)
    db.commit()
    db.refresh(audit_entry)
    return audit_entry


def get_user_active_roles(db: Session, user: User) -> list[Role]:
    """Gather all active roles assigned to a user via RbacUserRole table or matching User.role code."""
    rbac_user_roles = db.query(RbacUserRole).filter(RbacUserRole.user_id == user.id).all()
    roles_list = [ur.role for ur in rbac_user_roles if ur.role and ur.role.status == PermissionStatus.ACTIVE]
    role_ids = {r.id for r in roles_list if r}

    # Only fall back to legacy User.role if no dynamic RbacUserRole assignments exist
    if not role_ids and user.role:
        role_code = user.role.value if hasattr(user.role, "value") else str(user.role)
        role_code = role_code.lower()
        role_by_code = db.query(Role).filter(Role.status == PermissionStatus.ACTIVE, Role.code.ilike(role_code)).first()
        if not role_by_code:
            from app.db.seed_rbac import seed_rbac_data
            try:
                seed_rbac_data(db)
                role_by_code = db.query(Role).filter(Role.status == PermissionStatus.ACTIVE, Role.code.ilike(role_code)).first()
            except Exception:
                pass
        if role_by_code and role_by_code.id not in role_ids:
            roles_list.append(role_by_code)

    return roles_list


def get_user_effective_permissions_data(db: Session, user: User) -> EffectiveAccessSummary:
    """Calculate and return effective permissions for a user with source metadata."""
    # Active check
    if user.status != UserStatus.ACTIVE:
        return EffectiveAccessSummary(
            user_id=user.id,
            user_name=user.full_name,
            roles=[],
            departments=[],
            permissions=[],
        )

    # Gather user roles
    roles = get_user_active_roles(db, user)

    # ONLY true super_admin role gets universal wildcard bypass
    is_super_admin = any(r.code == "super_admin" for r in roles)

    # Gather user departments
    dept_users = db.query(DepartmentUser).filter(DepartmentUser.user_id == user.id).all()
    departments = [du.department.name for du in dept_users if du.department]

    all_permissions = db.query(Permission).all()
    effective_items: list[EffectivePermissionItem] = []

    if is_super_admin:
        for p in all_permissions:
            effective_items.append(
                EffectivePermissionItem(
                    permission_code=p.code,
                    module_code=p.module.code if p.module else "",
                    resource_code=p.resource.code if p.resource else "",
                    action_code=p.action.code if p.action else "",
                    granted=True,
                    source_type="SUPER_ADMIN",
                    source_name="Super Admin Role",
                    scope_type=DataScopeType.ALL,
                )
            )
        return EffectiveAccessSummary(
            user_id=user.id,
            user_name=user.full_name,
            roles=[r.name for r in roles] or ["Admin"],
            departments=departments,
            permissions=effective_items,
        )

    # Gather direct user overrides
    user_overrides = db.query(UserPermission).filter(UserPermission.user_id == user.id).all()
    override_map = {uo.permission_id: uo for uo in user_overrides}

    # Gather role permissions
    role_perm_map: dict[int, list[Role]] = {}
    for r in roles:
        for rp in r.permissions:
            if rp.granted:
                if rp.permission_id not in role_perm_map:
                    role_perm_map[rp.permission_id] = []
                role_perm_map[rp.permission_id].append(r)

    for p in all_permissions:
        # Check direct override first
        if p.id in override_map:
            uo = override_map[p.id]
            source_t = "DIRECT_GRANT" if uo.granted else "DIRECT_RESTRICTION"
            effective_items.append(
                EffectivePermissionItem(
                    permission_code=p.code,
                    module_code=p.module.code if p.module else "",
                    resource_code=p.resource.code if p.resource else "",
                    action_code=p.action.code if p.action else "",
                    granted=uo.granted,
                    source_type=source_t,
                    source_name=f"Direct Override: {uo.reason or ('Granted' if uo.granted else 'Restricted')}",
                    scope_type=DataScopeType.ALL,
                )
            )
        elif p.id in role_perm_map:
            granting_roles = role_perm_map[p.id]
            role_names = ", ".join([r.name for r in granting_roles])
            configured_scopes = [
                ds.scope_type
                for r in granting_roles
                for ds in (r.data_scopes or [])
                if ds.resource_id == p.resource_id and ds.action_id == p.action_id
            ]
            resolved_scope = (
                max(configured_scopes, key=lambda s: _SCOPE_RANK.get(s, 0))
                if configured_scopes
                else DataScopeType.ALL
            )
            effective_items.append(
                EffectivePermissionItem(
                    permission_code=p.code,
                    module_code=p.module.code if p.module else "",
                    resource_code=p.resource.code if p.resource else "",
                    action_code=p.action.code if p.action else "",
                    granted=True,
                    source_type="ROLE",
                    source_name=f"Role: {role_names}",
                    scope_type=resolved_scope,
                )
            )
        else:
            effective_items.append(
                EffectivePermissionItem(
                    permission_code=p.code,
                    module_code=p.module.code if p.module else "",
                    resource_code=p.resource.code if p.resource else "",
                    action_code=p.action.code if p.action else "",
                    granted=False,
                    source_type="NO_ACCESS",
                    source_name="Not Granted",
                    scope_type=DataScopeType.OWN,
                )
            )

    return EffectiveAccessSummary(
        user_id=user.id,
        user_name=user.full_name,
        roles=[r.name for r in roles],
        departments=departments,
        permissions=effective_items,
    )


_SCOPE_RANK: dict[DataScopeType, int] = {
    DataScopeType.OWN: 1,
    DataScopeType.ASSIGNED: 2,
    DataScopeType.CUSTOM: 3,
    DataScopeType.TEAM: 4,
    DataScopeType.DEPARTMENT: 5,
    DataScopeType.ALL: 6,
}

_RESOURCE_ALIASES: dict[str, str] = {
    "complaints": "vs_work_orders",
    "work_orders": "vs_work_orders",
    "kits": "vs_configuration",
    "vehicle_service": "vs_dashboard",
    "vehicle_service_module": "vs_dashboard",
    "onboarding": "hr_onboarding",
    "recruitment": "hr_recruitment",
    "attendance": "hr_attendance",
    "leave": "hr_leave",
    "payroll": "hr_payroll",
    "self_service": "hr_self_service",
}


def get_user_data_scope(
    db: Session,
    user: User,
    resource_code: str,
    action_code: str = "view",
) -> DataScopeType:
    """Resolve the widest DataScopeType configured for the user's active roles on a resource/action."""
    roles = get_user_active_roles(db, user)
    role_codes = {r.code.lower() for r in roles if r and r.code}
    if any(c in ("super_admin", "admin", "sales_manager") for c in role_codes):
        return DataScopeType.ALL

    resolved_resource = (resource_code or "").lower().strip()
    resolved_resource = _RESOURCE_ALIASES.get(resolved_resource, resolved_resource)
    resolved_action = (action_code or "view").lower().strip()

    perm = (
        db.query(Permission)
        .join(Permission.resource)
        .join(Permission.action)
        .filter(
            func.lower(Resource.code) == resolved_resource,
            func.lower(Action.code) == resolved_action,
        )
        .first()
    )
    if perm:
        user_perm = (
            db.query(UserPermission)
            .filter(UserPermission.user_id == user.id, UserPermission.permission_id == perm.id)
            .first()
        )
        if user_perm is not None and user_perm.granted:
            return DataScopeType.ALL

    role_ids = [r.id for r in roles]
    if not role_ids:
        return DataScopeType.ALL

    scopes = (
        db.query(RoleDataScope.scope_type)
        .join(RoleDataScope.resource)
        .join(RoleDataScope.action)
        .filter(
            RoleDataScope.role_id.in_(role_ids),
            func.lower(Resource.code) == resolved_resource,
            func.lower(Action.code) == resolved_action,
        )
        .all()
    )
    if not scopes:
        scopes = (
            db.query(RoleDataScope.scope_type)
            .join(RoleDataScope.resource)
            .filter(
                RoleDataScope.role_id.in_(role_ids),
                func.lower(Resource.code) == resolved_resource,
            )
            .all()
        )
    if not scopes:
        return DataScopeType.ALL

    return max((row[0] for row in scopes), key=lambda s: _SCOPE_RANK.get(s, 0))


def can_user(
    db: Session,
    user: User,
    action_code: str,
    resource_code: str,
    record: Any | None = None,
) -> bool:
    """Central authorization engine: evaluates user status, roles, overrides, and scopes."""
    if not user or user.status != UserStatus.ACTIVE:
        return False

    # 1. Super Admin check: only true super_admin role gets universal wildcard
    roles = get_user_active_roles(db, user)
    if any(r.code == "super_admin" for r in roles):
        return True

    # Parse inputs to resolve module, resource, and action
    module_code = None
    resolved_resource = (resource_code or "").lower().strip()
    resolved_action = (action_code or "").lower().strip()

    RESOURCE_ALIASES: dict[str, str] = {
        "complaints": "vs_work_orders",
        "work_orders": "vs_work_orders",
        "kits": "vs_configuration",
        "vehicle_service": "vs_dashboard",
        "vehicle_service_module": "vs_dashboard",
        "onboarding": "hr_onboarding",
        "recruitment": "hr_recruitment",
        "attendance": "hr_attendance",
        "leave": "hr_leave",
        "payroll": "hr_payroll",
        "self_service": "hr_self_service",
    }

    if ":" in resource_code:
        parts = resource_code.split(":")
        if len(parts) == 3:
            module_code, resolved_resource, resolved_action = parts[0].lower().strip(), parts[1].lower().strip(), parts[2].lower().strip()
        elif len(parts) == 2:
            if parts[1].lower().strip() in ["view", "create", "edit", "delete", "export", "import", "approve"]:
                resolved_resource, resolved_action = parts[0].lower().strip(), parts[1].lower().strip()
            else:
                module_code, resolved_resource = parts[0].lower().strip(), parts[1].lower().strip()

    if resolved_resource in RESOURCE_ALIASES:
        resolved_resource = RESOURCE_ALIASES[resolved_resource]

    # Find matching permission in DB
    perm_query = db.query(Permission).join(Permission.resource).join(Permission.action)
    if module_code:
        perm_query = perm_query.join(Permission.module).filter(func.lower(Module.code) == module_code)

    perm = perm_query.filter(
        func.lower(Resource.code) == resolved_resource,
        func.lower(Action.code) == resolved_action
    ).first()

    if not perm:
        # Secondary fallback: search by code ending with :resource_code:action_code
        perm = db.query(Permission).filter(Permission.code.ilike(f"%:{resolved_resource}:{resolved_action}")).first()

    if not perm:
        # Module-level view check: if resolved_resource is a module code and action is view,
        # grant if user has view permission on any resource in that module
        if resolved_action == "view":
            mod = db.query(Module).filter(or_(func.lower(Module.code) == resolved_resource, func.lower(Module.name) == resolved_resource)).first()
            if mod:
                for res in mod.resources:
                    if can_user(db, user, "view", res.code, record):
                        return True
        # Permission not registered or resource unmapped -> Default Deny
        return False

    # 2. Direct User Override
    user_perm = (
        db.query(UserPermission)
        .filter(UserPermission.user_id == user.id, UserPermission.permission_id == perm.id)
        .first()
    )
    if user_perm is not None:
        if not user_perm.granted:
            return False
        return True

    # 3. Combined Role Permissions
    has_role_grant = False
    role_ids = [r.id for r in roles]
    if role_ids:
        rp = (
            db.query(RolePermission)
            .filter(
                RolePermission.role_id.in_(role_ids),
                RolePermission.permission_id == perm.id,
                RolePermission.granted == True,
            )
            .first()
        )
        if rp:
            has_role_grant = True

    if not has_role_grant:
        return False

    # 4. Record Scope Check (if record provided)
    if record is not None:
        scope = get_user_data_scope(db, user, resolved_resource, resolved_action)
        if scope == DataScopeType.ALL:
            return True
        assigned_to = getattr(record, "assigned_to", None)
        created_by = getattr(record, "created_by", None)
        user_id = getattr(record, "user_id", None)
        return assigned_to == user.id or assigned_to is None or created_by == user.id or user_id == user.id

    return True


def get_user_field_permissions(db: Session, user: User, resource_code: str) -> dict[str, FieldPermissionType]:
    """Get field-level access overrides for a specific resource."""
    roles = get_user_active_roles(db, user)
    if any(r.code == "super_admin" for r in roles):
        return {}

    rbac_user_roles = db.query(RbacUserRole).filter(RbacUserRole.user_id == user.id).all()
    role_ids = [ur.role_id for ur in rbac_user_roles]

    if not role_ids:
        return {}

    field_perms = (
        db.query(RoleFieldPermission)
        .join(RoleFieldPermission.resource)
        .filter(RoleFieldPermission.role_id.in_(role_ids), RoleFieldPermission.resource.has(code=resource_code))
        .all()
    )

    result = {}
    for fp in field_perms:
        result[fp.field_name] = fp.permission_type
    return result
