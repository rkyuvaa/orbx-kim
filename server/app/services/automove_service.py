import logging
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.deps import is_lead_application
from app.models import (
    Activity,
    ActivityLog,
    Application,
    ApplicationStatus,
    CrmLeadCustomFieldValue,
    CrmTabField,
    PipelineStage,
    StageAutomoveRule,
    User,
)
from app.models.notification import PlannedActivity
from app.services.auth import touch_application

logger = logging.getLogger(__name__)


def _matches_operator(val: object, operator: str, condition_value: str | None) -> bool:
    """Evaluate standard/custom scalar condition operators uniformly."""
    if operator == "is_filled":
        if val is None:
            return False
        s = str(val).strip()
        if not s:
            return False
        try:
            return float(s) != 0.0
        except ValueError:
            return True

    if operator == "equals":
        if val is None:
            return False
        actual = str(val).strip().lower()
        targets = [t.strip().lower() for t in (condition_value or "").split(",") if t.strip()]
        return actual in targets if targets else actual == ""

    if operator == "not_equals":
        actual = str(val).strip().lower() if val is not None else ""
        targets = [t.strip().lower() for t in (condition_value or "").split(",") if t.strip()]
        return actual != "" and actual not in targets

    if operator == "greater_than":
        if val is None or condition_value is None or str(condition_value).strip() == "":
            return False
        try:
            return float(val) > float(str(condition_value).strip())
        except (TypeError, ValueError):
            return False

    return False


def _evaluate_rule_condition(db: Session, app: Application, rule: StageAutomoveRule) -> bool:
    """Check whether a single StageAutomoveRule's trigger condition holds for `app`."""
    if rule.trigger_type == "standard_field":
        val = getattr(app, rule.field_name, None) if rule.field_name else None
        return _matches_operator(val, rule.condition_operator, rule.condition_value)

    if rule.trigger_type == "custom_field":
        if not rule.field_id:
            return False
        rec = (
            db.query(CrmLeadCustomFieldValue)
            .filter(
                CrmLeadCustomFieldValue.application_id == app.id,
                CrmLeadCustomFieldValue.field_id == rule.field_id,
            )
            .first()
        )
        if not rec:
            return False
        if rule.condition_operator == "is_verified":
            return rec.is_verified is True
        if rule.condition_operator == "is_filled" and rec.file_metadata is not None:
            return True
        return _matches_operator(rec.value, rule.condition_operator, rule.condition_value)

    if rule.trigger_type == "document_verification":
        if rule.field_id:
            rec = (
                db.query(CrmLeadCustomFieldValue)
                .filter(
                    CrmLeadCustomFieldValue.application_id == app.id,
                    CrmLeadCustomFieldValue.field_id == rule.field_id,
                )
                .first()
            )
            return bool(rec and rec.is_verified)
        docs = (
            db.query(CrmLeadCustomFieldValue)
            .join(CrmTabField, CrmLeadCustomFieldValue.field_id == CrmTabField.id)
            .filter(
                CrmLeadCustomFieldValue.application_id == app.id,
                CrmTabField.field_type == "file",
            )
            .all()
        )
        return bool(docs and all(d.is_verified for d in docs))

    if rule.trigger_type == "activity_event":
        event_key = (rule.field_name or "").strip().lower()
        if event_key == "user_log_added":
            return (
                db.query(ActivityLog.id)
                .filter(
                    ActivityLog.application_id == app.id,
                    ActivityLog.field_name == "User Log",
                )
                .first()
                is not None
            )
        if event_key == "planned_activity_scheduled":
            return (
                db.query(PlannedActivity.id)
                .filter(PlannedActivity.application_id == app.id)
                .first()
                is not None
            )
        if event_key == "planned_activity_completed":
            return (
                db.query(PlannedActivity.id)
                .filter(
                    PlannedActivity.application_id == app.id,
                    PlannedActivity.status == "COMPLETED",
                )
                .first()
                is not None
            )

    return False


def evaluate_automove_rules(db: Session, app: Application, user: User | None = None) -> list[str]:
    """
    Evaluates active stage auto-move rules against the application state.
    Enforces module isolation, skips archived/lost records, prevents backward moves
    unless source_stage_key is explicitly targeted, and supports chained transitions.
    """
    if getattr(app, "is_archived", False):
        return []
    current_stage_lower = (getattr(app, "stage_key", None) or "").strip().lower()
    if app.status == ApplicationStatus.REJECTED or current_stage_lower in ("lost", "rejected"):
        return []

    try:
        rules = (
            db.query(StageAutomoveRule)
            .filter(StageAutomoveRule.is_enabled == True)
            .order_by(StageAutomoveRule.id.asc())
            .all()
        )
    except Exception as err:
        logger.error(f"Error loading automove rules: {err}")
        return []

    if not rules:
        return []

    app_module = "LEAD" if is_lead_application(app, db) else "OPPORTUNITY"
    stage_rows = db.query(PipelineStage).all()
    stages_by_key = {s.key.lower(): s for s in stage_rows if s.key}

    moved_messages: list[str] = []
    actor_id = user.id if user else None
    fired_rule_ids: set[int] = set()

    for _ in range(len(rules)):
        moved_in_pass = False
        for rule in rules:
            if rule.id in fired_rule_ids:
                continue

            rule_module = (getattr(rule, "module", None) or "LEAD").strip().upper()
            if rule_module != app_module:
                continue

            current_app_stage = (getattr(app, "stage_key", None) or "").strip()
            current_lower = current_app_stage.lower()

            if rule.source_stage_key:
                if current_lower != rule.source_stage_key.strip().lower():
                    continue

            target_key = (getattr(rule, "target_stage_key", None) or rule.target_status or "").strip().lower()
            if not target_key or current_lower == target_key:
                continue

            target_stage_obj = stages_by_key.get(target_key)
            current_stage_obj = stages_by_key.get(current_lower)

            # Prevent silent backward stage moves when no explicit source_stage_key is set
            if (
                not rule.source_stage_key
                and target_stage_obj is not None
                and current_stage_obj is not None
                and target_stage_obj.order_index <= current_stage_obj.order_index
            ):
                continue

            if not _evaluate_rule_condition(db, app, rule):
                continue

            target_status_enum = None
            if target_stage_obj and target_stage_obj.status:
                target_status_enum = target_stage_obj.status
            else:
                try:
                    target_status_enum = ApplicationStatus(rule.target_status.upper())
                except (ValueError, AttributeError):
                    pass

            old_stage_val = current_app_stage or str(app.status.value if hasattr(app.status, "value") else app.status)
            target_display = target_stage_obj.label if target_stage_obj else target_key.title()

            setattr(app, "stage_key", target_key)
            if target_status_enum:
                app.status = target_status_enum

            touch_application(db, app)

            log_msg = f"Auto-moved stage to '{target_display}' (Rule: '{rule.name}')"
            db.add(
                ActivityLog(
                    application_id=app.id,
                    actor_id=actor_id,
                    field_name="Stage (Auto-Move)",
                    old_value=old_stage_val,
                    new_value=f"{target_display} [Rule: {rule.name}]",
                )
            )
            db.add(
                Activity(
                    application_id=app.id,
                    actor_id=actor_id,
                    action=log_msg,
                )
            )
            db.commit()
            db.refresh(app)
            moved_messages.append(log_msg)
            fired_rule_ids.add(rule.id)
            moved_in_pass = True
            logger.info(f"App {app.app_no}: {log_msg}")

        if not moved_in_pass:
            break

    return moved_messages
