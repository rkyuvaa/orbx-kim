import type {
  CrmConditionalRuleItem,
  CrmDependentRulesConfig,
  CrmLeadCustomFieldValue,
  CrmTabFieldConfig,
} from '@/types';

export interface EvaluatedFieldState {
  visible: boolean;
  required: boolean;
  readonly: boolean;
  conditionallyHidden: boolean;
  conditionallyRequired: boolean;
}

export function normalizeDependentRules(
  dependentRules?: CrmDependentRulesConfig | null,
): { enabled: boolean; rules: CrmConditionalRuleItem[] } {
  if (!dependentRules) {
    return { enabled: false, rules: [] };
  }
  if (dependentRules.enabled === false) {
    return { enabled: false, rules: [] };
  }
  const explicitRules = Array.isArray(dependentRules.rules)
    ? dependentRules.rules.filter((r) => Boolean(r && r.depends_on_field_id))
    : [];
  if (explicitRules.length > 0) {
    return { enabled: true, rules: explicitRules };
  }
  if (dependentRules.depends_on_field_id) {
    return {
      enabled: true,
      rules: [
        {
          depends_on_field_id: dependentRules.depends_on_field_id,
          depends_on_field_name: dependentRules.depends_on_field_name ?? null,
          condition: dependentRules.condition || 'equals',
          value: dependentRules.value ?? null,
          values: dependentRules.values ?? [],
          action: dependentRules.action || 'show',
        },
      ],
    };
  }
  return { enabled: false, rules: [] };
}

function resolveOptionEquivalentValues(
  rawTarget: string,
  parentField?: CrmTabFieldConfig | null,
): Set<string> {
  const candidates = new Set<string>();
  const norm = rawTarget.trim().toLowerCase();
  if (!norm) return candidates;
  candidates.add(norm);
  for (const opt of parentField?.options || []) {
    const valNorm = String(opt.value ?? '').trim().toLowerCase();
    const lblNorm = String(opt.label ?? '').trim().toLowerCase();
    if (norm === valNorm || norm === lblNorm) {
      if (valNorm) candidates.add(valNorm);
      if (lblNorm) candidates.add(lblNorm);
    }
  }
  return candidates;
}

export function matchesConditionalRule(
  rule: CrmConditionalRuleItem,
  parentField: CrmTabFieldConfig | undefined,
  parentRawValue: string | null | undefined,
  hasFileMetadata = false,
): boolean {
  const cond = rule.condition || 'equals';
  const rawStr = parentRawValue !== undefined && parentRawValue !== null ? String(parentRawValue) : '';
  const trimmed = rawStr.trim();
  const isFilled =
    parentField?.field_type === 'file' ? Boolean(hasFileMetadata || trimmed !== '') : trimmed !== '';

  if (cond === 'is_filled') return isFilled;
  if (cond === 'is_empty') return !isFilled;

  if (cond === 'greater_than' || cond === 'less_than') {
    if (trimmed === '') return false;
    const actualNum = Number(trimmed);
    const targetNum = Number((rule.value ?? '').toString().trim());
    if (!Number.isFinite(actualNum) || !Number.isFinite(targetNum)) return false;
    return cond === 'greater_than' ? actualNum > targetNum : actualNum < targetNum;
  }

  const targetList: string[] = [];
  if (Array.isArray(rule.values) && rule.values.length > 0) {
    targetList.push(...rule.values.map((v) => String(v ?? '')));
  } else if (rule.value !== undefined && rule.value !== null && String(rule.value).trim() !== '') {
    targetList.push(String(rule.value));
  }

  const actualEquivalents = resolveOptionEquivalentValues(rawStr, parentField);
  const anyMatches = targetList.some((target) => {
    const targetEquivalents = resolveOptionEquivalentValues(target, parentField);
    for (const t of targetEquivalents) {
      if (actualEquivalents.has(t)) return true;
    }
    return false;
  });

  if (cond === 'equals' || cond === 'in') {
    if (targetList.length === 0) return trimmed === '';
    return anyMatches;
  }
  if (cond === 'not_equals' || cond === 'not_in') {
    if (targetList.length === 0) return trimmed !== '';
    return !anyMatches;
  }
  return false;
}

export function evaluateCustomFieldState(
  field: CrmTabFieldConfig,
  {
    formState,
    storedValues,
    fileMetadataState,
    currentStageKey,
    userRole,
    isFinancierLocked,
    allFields,
  }: {
    formState: Record<number, string>;
    storedValues: CrmLeadCustomFieldValue[];
    fileMetadataState?: Record<number, any>;
    currentStageKey: string;
    userRole: string;
    isFinancierLocked?: boolean;
    allFields: CrmTabFieldConfig[];
  },
): EvaluatedFieldState {
  if (field.is_archived) {
    return { visible: false, required: false, readonly: true, conditionallyHidden: false, conditionallyRequired: false };
  }

  const perm = field.field_permissions?.[userRole];
  if (perm && perm.view === false) {
    return { visible: false, required: false, readonly: true, conditionallyHidden: false, conditionallyRequired: false };
  }

  const stageRule = field.stage_rules?.[currentStageKey] || {};
  const baseVisible = stageRule.visible !== undefined ? Boolean(stageRule.visible) : Boolean(field.is_visible);
  const baseRequired = stageRule.required !== undefined ? Boolean(stageRule.required) : Boolean(field.is_required);
  const baseReadonly =
    (stageRule.readonly !== undefined ? Boolean(stageRule.readonly) : Boolean(field.is_readonly)) ||
    Boolean(isFinancierLocked);

  if (!baseVisible) {
    return {
      visible: false,
      required: false,
      readonly: baseReadonly,
      conditionallyHidden: false,
      conditionallyRequired: false,
    };
  }

  const { enabled, rules } = normalizeDependentRules(field.dependent_rules);
  if (!enabled || rules.length === 0) {
    return {
      visible: true,
      required: baseRequired,
      readonly: baseReadonly,
      conditionallyHidden: false,
      conditionallyRequired: false,
    };
  }

  let visible = true;
  let conditionallyHidden = false;
  let conditionallyRequired = false;

  const showRules = rules.filter((r) => (r.action || 'show') === 'show' || r.action === 'show_and_require');
  const evaluated = rules.map((r) => {
    const parentId = r.depends_on_field_id;
    const parentField = parentId ? allFields.find((af) => af.id === parentId) : undefined;
    const storedMatch = parentId ? storedValues.find((v) => v.field_id === parentId) : undefined;
    const parentRaw =
      parentId && formState[parentId] !== undefined
        ? formState[parentId]
        : storedMatch?.value ?? parentField?.default_value ?? '';
    const hasFile = parentId
      ? Boolean(fileMetadataState?.[parentId] || storedMatch?.file_metadata)
      : false;
    return { rule: r, matched: matchesConditionalRule(r, parentField, parentRaw, hasFile) };
  });

  if (showRules.length > 0) {
    const anyShowMatched = evaluated.some(
      ({ rule, matched }) => matched && ((rule.action || 'show') === 'show' || rule.action === 'show_and_require'),
    );
    if (!anyShowMatched) {
      visible = false;
      conditionallyHidden = true;
    }
  }

  if (evaluated.some(({ rule, matched }) => matched && rule.action === 'hide')) {
    visible = false;
    conditionallyHidden = true;
  }

  if (
    visible &&
    evaluated.some(
      ({ rule, matched }) => matched && (rule.action === 'require' || rule.action === 'show_and_require'),
    )
  ) {
    conditionallyRequired = true;
  }

  return {
    visible,
    required: visible ? baseRequired || conditionallyRequired : false,
    readonly: baseReadonly,
    conditionallyHidden,
    conditionallyRequired,
  };
}
