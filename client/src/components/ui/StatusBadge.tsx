import { statusMeta } from '@/utils/format';
import type { ApplicationStatus } from '@/types';

export default function StatusBadge({ status }: { status: ApplicationStatus }) {
  const meta = statusMeta(status);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        padding: '4px 10px',
        borderRadius: 6,
        fontSize: 12,
        fontWeight: 500,
        backgroundColor: meta.bg,
        color: meta.color,
        border: `1px solid ${meta.dot}30`,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: '50%',
          backgroundColor: meta.dot,
          flexShrink: 0,
        }}
      />
      {meta.label}
    </span>
  );
}
