import { useMemo, useState } from 'react';
import { X, CheckCircle, XCircle, Shield, Award, MapPin, Search } from 'lucide-react';
import {
  useGetPermissionsRegistryQuery,
  useGetUserEffectivePermissionsQuery,
  useUpdateUserPermissionOverrideMutation,
} from '../../api/rbacApi';
import { usePermission } from '../../context/AuthPermissionContext';

export default function EffectiveAccessModal({
  userId,
  userName,
  onClose,
}: {
  userId: number;
  userName: string;
  onClose: () => void;
}) {
  const { can } = usePermission();
  const canEditPermissions = can('edit', 'permissions');
  const { data, isLoading } = useGetUserEffectivePermissionsQuery(userId);
  const { data: registry } = useGetPermissionsRegistryQuery(undefined, { skip: !canEditPermissions });
  const [updateOverride, { isLoading: isUpdating }] = useUpdateUserPermissionOverrideMutation();
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [updatingCode, setUpdatingCode] = useState<string | null>(null);

  const permIdByCode = useMemo(() => {
    const map: Record<string, number> = {};
    if (!registry) return map;
    for (const mod of registry) {
      for (const res of mod.resources) {
        for (const act of res.actions) {
          if (act.permission_id) {
            map[`${mod.code}:${res.code}:${act.code}`] = act.permission_id;
          }
        }
      }
    }
    return map;
  }, [registry]);

  const moduleOptions = useMemo(() => {
    if (!data?.permissions) return [];
    return Array.from(new Set(data.permissions.map((p) => p.module_code).filter(Boolean))).sort();
  }, [data]);

  const filteredPermissions = useMemo(() => {
    if (!data?.permissions) return [];
    const q = search.trim().toLowerCase();
    return data.permissions.filter((p) => {
      if (moduleFilter !== 'ALL' && p.module_code !== moduleFilter) return false;
      if (!q) return true;
      return (
        p.permission_code.toLowerCase().includes(q) ||
        p.resource_code.toLowerCase().includes(q) ||
        p.module_code.toLowerCase().includes(q)
      );
    });
  }, [data, moduleFilter, search]);

  const handleToggleOverride = async (permissionCode: string, nextGranted: boolean) => {
    const permissionId = permIdByCode[permissionCode];
    if (!permissionId) return;
    setUpdatingCode(permissionCode);
    try {
      await updateOverride({
        user_id: userId,
        permission_id: permissionId,
        granted: nextGranted,
        reason: nextGranted ? 'Direct Grant via Inspector' : 'Direct Restriction via Inspector',
      }).unwrap();
    } catch (err: any) {
      alert(err?.data?.detail || 'Failed to update user permission override');
    } finally {
      setUpdatingCode(null);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(10, 25, 15, 0.45)',
        backdropFilter: 'blur(4px)',
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 850,
          maxHeight: '90vh',
          background: '#FFFFFF',
          borderRadius: 16,
          boxShadow: '0 20px 40px rgba(0,0,0,0.15)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid #E4EBE1',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '20px 24px',
            backgroundColor: '#203020',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                background: 'rgba(255,255,255,0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Shield size={22} color="#A3E635" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Effective Access Inspector</h3>
              <p style={{ margin: '2px 0 0', fontSize: 14, opacity: 0.85 }}>{userName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#FFFFFF',
              cursor: 'pointer',
              opacity: 0.8,
              padding: 6,
            }}
          >
            <X size={22} />
          </button>
        </div>

        {/* Content Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
          {isLoading ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#7A8B80' }}>Calculating permissions...</div>
          ) : !data ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#7A8B80' }}>No permission details found.</div>
          ) : (
            <div>
              {/* Summary Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
                <div style={{ padding: 16, background: '#F4F7F4', borderRadius: 12, border: '1px solid #E4EBE1' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 700, color: '#04552B', textTransform: 'uppercase' }}>
                    <Award size={16} /> Assigned Roles
                  </div>
                  <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {data.roles.length > 0 ? (
                      data.roles.map((r) => (
                        <span key={r} style={{ padding: '3px 10px', background: '#EAF6E8', color: '#16C47F', borderRadius: 20, fontSize: 13.5, fontWeight: 600 }}>
                          {r}
                        </span>
                      ))
                    ) : (
                      <span style={{ fontSize: 14, color: '#9BA99F' }}>No roles assigned</span>
                    )}
                  </div>
                </div>

                <div style={{ padding: 16, background: '#F4F7F4', borderRadius: 12, border: '1px solid #E4EBE1' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 700, color: '#04552B', textTransform: 'uppercase' }}>
                    <MapPin size={16} /> Departments
                  </div>
                  <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {data.departments.length > 0 ? (
                      data.departments.map((d) => (
                        <span key={d} style={{ padding: '3px 10px', background: '#EAF6E8', color: '#04552B', borderRadius: 20, fontSize: 13.5, fontWeight: 600 }}>
                          {d}
                        </span>
                      ))
                    ) : (
                      <span style={{ fontSize: 14, color: '#9BA99F' }}>No department assigned</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Effective Permission Matrix List */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
                <h4 style={{ fontSize: 14, fontWeight: 700, color: '#023020', margin: 0 }}>
                  Calculated Permissions ({data.permissions.filter((p) => p.granted).length} Granted)
                </h4>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ position: 'relative' }}>
                    <Search size={14} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#7A8B80' }} />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter (e.g. inv_stock)..."
                      style={{ padding: '6px 10px 6px 28px', borderRadius: 8, border: '1px solid #D8E2D5', fontSize: 13.5, width: 180 }}
                    />
                  </div>
                  <select
                    value={moduleFilter}
                    onChange={(e) => setModuleFilter(e.target.value)}
                    style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #D8E2D5', fontSize: 13.5, background: '#FFF' }}
                  >
                    <option value="ALL">All Modules</option>
                    {moduleOptions.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ borderRadius: 10, border: '1px solid #E4EBE1', overflow: 'hidden' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: '#F8FAF8', borderBottom: '1px solid #E4EBE1', color: '#44584C' }}>
                      <th style={{ padding: '10px 14px' }}>Permission Code</th>
                      <th style={{ padding: '10px 14px' }}>Status</th>
                      <th style={{ padding: '10px 14px' }}>Permission Origin / Source</th>
                      <th style={{ padding: '10px 14px' }}>Scope</th>
                      {canEditPermissions && <th style={{ padding: '10px 14px', textAlign: 'right' }}>Direct Override</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPermissions.map((p) => {
                      const canOverride = canEditPermissions && p.source_type !== 'SUPER_ADMIN' && Boolean(permIdByCode[p.permission_code]);
                      const busy = isUpdating && updatingCode === p.permission_code;
                      return (
                      <tr key={p.permission_code} style={{ borderBottom: '1px solid #F0F4F0' }}>
                        <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontWeight: 600, color: '#023020' }}>
                          {p.permission_code}
                        </td>
                        <td style={{ padding: '10px 14px' }}>
                          {p.granted ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#16C47F', fontWeight: 700, fontSize: 13.5 }}>
                              <CheckCircle size={14} /> Granted
                            </span>
                          ) : (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#DC2626', fontWeight: 700, fontSize: 13.5 }}>
                              <XCircle size={14} /> Denied
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '10px 14px', color: '#44584C' }}>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 6,
                              fontSize: 12.5,
                              fontWeight: 600,
                              background:
                                p.source_type === 'SUPER_ADMIN'
                                  ? '#FEF3C7'
                                  : p.source_type === 'ROLE'
                                  ? '#E0F2FE'
                                  : p.source_type === 'DIRECT_GRANT'
                                  ? '#DCFCE7'
                                  : p.source_type === 'DIRECT_RESTRICTION'
                                  ? '#FEE2E2'
                                  : '#F3F4F6',
                              color:
                                p.source_type === 'SUPER_ADMIN'
                                  ? '#92400E'
                                  : p.source_type === 'ROLE'
                                  ? '#0369A1'
                                  : p.source_type === 'DIRECT_GRANT'
                                  ? '#15803D'
                                  : p.source_type === 'DIRECT_RESTRICTION'
                                  ? '#B91C1C'
                                  : '#374151',
                            }}
                          >
                            {p.source_name}
                          </span>
                        </td>
                        <td style={{ padding: '10px 14px', fontSize: 13.5, color: '#7A8B80' }}>{p.scope_type}</td>
                        {canEditPermissions && (
                          <td style={{ padding: '10px 14px', textAlign: 'right' }}>
                            {canOverride ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleOverride(p.permission_code, !p.granted)}
                                style={{
                                  padding: '4px 10px',
                                  borderRadius: 6,
                                  fontSize: 12.5,
                                  fontWeight: 700,
                                  cursor: busy ? 'not-allowed' : 'pointer',
                                  border: `1px solid ${p.granted ? '#FCA5A5' : '#86EFAC'}`,
                                  background: p.granted ? '#FEF2F2' : '#F0FDF4',
                                  color: p.granted ? '#DC2626' : '#15803D',
                                }}
                              >
                                {busy ? 'Saving...' : p.granted ? 'Restrict' : 'Grant'}
                              </button>
                            ) : (
                              <span style={{ fontSize: 12.5, color: '#9BA99F' }}>—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
