# Plan: One-time admin reopen RESOLVED -> IN_PROGRESS

## Understanding
A few legacy work orders are RESOLVED without the mandatory fields (odometer, est. delivery date,
customer/technician voice). Requirement: an **admin-only one-time option** to move such a work order
back RESOLVED -> IN_PROGRESS (bypassing the mandatory-field start guard). After the user fills the
required fields, the normal **End Service** (IN_PROGRESS -> RESOLVED) flow applies unchanged.

## Decision (confirmed by user)
Admin-only `reopen: true` flag on the existing `PATCH /complaints/{id}` + a "Reopen Work Order" button
in the detail view, visible only to admins when status is RESOLVED. Follows the existing
`bypass_otp` admin-only precedent (`vehicle_service.py:1958`).

## Current state (verified)
- RESOLVED -> IN_PROGRESS is an invalid transition: 409 at `vehicle_service.py:1782-1786`.
- Start guard (`vehicle_service.py:1794+`) fires on any IN_PROGRESS transition with `timer_started_at`
  set and enforces job-work assignee, odometer, est. delivery date, voices.
- Admin check patterns: `current_user.role == UserRole.ADMIN` plus rbac role codes
  `super_admin`/`admin` via `get_user_active_roles` (`vehicle_service.py:1175`, `1959-1964`).
- Frontend: `isAdminUser = isSuperAdmin || currentUser?.role === 'ADMIN'` already exists at
  `VSWorkOrdersTab.tsx:564`. Start/End Service button at ~line 3150.

## Changes

### 1. Backend — `server/app/schemas/vehicle_service.py`
Add to `VSComplaintUpdate`: `reopen: Optional[bool] = None`

### 2. Backend — `server/app/api/v1/vehicle_service.py` (`update_complaint`)
- Compute `is_admin` once (role == ADMIN or role codes super_admin/admin, same as line 1959-1964).
- If `payload.reopen` is truthy:
  - require `is_admin`, else 403 "Only admin can reopen a resolved work order"
  - require `complaint.status == RESOLVED` and `payload.status == IN_PROGRESS`, else 409
  - allow the transition (treat as valid), set `timer_started_at` = payload value or now,
    `timer_ended_at = None`
  - SKIP the mandatory-field start guard for this reopen (guard condition gains `and not payload.reopen`)
- Non-reopen RESOLVED -> IN_PROGRESS stays 409 as today.

### 3. Frontend — `client/src/types/vehicleService.ts` + `VSWorkOrdersTab.tsx`
- Add `reopen?: boolean` to `VSComplaintUpdate` type (check where it's defined; updateComplaint passes body through).
- In the manage detail view, next to Start/End Service button: render a **"Reopen Work Order"**
  button only when `isAdminUser && selectedComplaint.status === 'RESOLVED'`.
- Handler `handleReopenWorkOrder`: confirm dialog, then
  `updateComplaint({ id, body: { status: 'IN_PROGRESS', reopen: true, timer_started_at: new Date().toISOString() } })`,
  update local state (timerRunning etc.), toast success.
- After reopen, the existing End Service button works (IN_PROGRESS -> RESOLVED already valid);
  no change to End Service gating (out of scope).

### 4. Tests — `server/tests/test_vehicle_service_workflow.py`
- Non-admin PATCH `{status: IN_PROGRESS, reopen: true}` on RESOLVED work order -> 403.
- Admin PATCH `{status: IN_PROGRESS, reopen: true}` on RESOLVED work order without odometer/voices -> 200, status IN_PROGRESS, timer_ended_at cleared.
- Non-admin PATCH `{status: IN_PROGRESS}` without flag -> still 409 (existing assertion covers).
- After reopen, `{status: RESOLVED, timer_ended_at: ...}` -> 200 (already covered by existing resolved flow).

## Validation
1. `cd client && npm run typecheck` — no new errors in touched files.
2. `cd server && ruff check app/api/v1/vehicle_service.py app/schemas/vehicle_service.py` — no new findings in changed lines; `python -m pytest tests/test_vehicle_service_workflow.py -q` passes.
3. Manual: legacy RESOLVED row -> admin sees Reopen button -> reopen -> fill fields -> End Service -> RESOLVED. Non-admin sees no button and gets 403 via API.

## Risks / notes
- Reopen restarts the service timer; `service_hours` recalculation on End Service uses `timer_started_at`, so reopened duration is measured from reopen time (acceptable; note it).
- The flag is a standing admin capability, not literally single-use per record — "one-time" here means a deliberate admin action per work order, matching the bypass_otp pattern.
