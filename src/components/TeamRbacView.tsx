import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  ErpModule,
  MemberStatus,
  Organization,
  ROLE_ALLOWED_MODULES,
  TeamMember,
  USER_ROLES,
  UserRole,
  Warehouse,
} from '../types/erp';
import { createTeamMember, deleteTeamMember, updateTeamMember } from '../lib/erpService';
import { exportToExcel } from '../lib/exportUtils';

interface TeamRbacViewProps {
  uid: string;
  organization: Organization;
  teamMembers: TeamMember[];
  warehouses: Warehouse[];
  activePreviewRole: UserRole;
  onSelectPreviewRole: (role: UserRole) => void;
  onRefresh: () => Promise<void>;
}

const MODULE_LABELS: Record<ErpModule, string> = {
  dashboard: 'Dashboard',
  warehouses: 'Warehouses',
  orders: 'Orders',
  receiving: 'Receiving',
  inventory: 'Inventory',
  sanitization: 'Erasure',
  remarketing: 'Remarketing',
  settlements: 'Settlements',
  ar: 'AR Invoices',
  ap: 'AP Bills',
  accounting: 'General Ledger',
  clients: 'Clients',
  team: 'Team & RBAC',
  integrations: 'API & Excel',
  training: 'SOP Manuals',
  settings: 'Settings',
};

const ALL_MODULES: ErpModule[] = [
  'dashboard',
  'warehouses',
  'orders',
  'receiving',
  'inventory',
  'sanitization',
  'remarketing',
  'settlements',
  'ar',
  'ap',
  'accounting',
  'clients',
  'team',
  'integrations',
  'training',
  'settings',
];

export const TeamRbacView: React.FC<TeamRbacViewProps> = ({
  uid,
  organization,
  teamMembers,
  warehouses,
  activePreviewRole,
  onSelectPreviewRole,
  onRefresh,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('Warehouse Tech');
  const [assignedWarehouse, setAssignedWarehouse] = useState(warehouses[0]?.code || 'ALL');
  const [status, setStatus] = useState<MemberStatus>('Active');

  const warehouseOptions = useMemo(() => {
    const base = ['ALL'];
    warehouses.forEach((w) => {
      if (!base.includes(w.code)) base.push(w.code);
    });
    return base;
  }, [warehouses]);

  const filteredMembers = useMemo(() => {
    if (roleFilter === 'ALL') return teamMembers;
    return teamMembers.filter((m) => m.role === roleFilter);
  }, [teamMembers, roleFilter]);

  const activeCount = teamMembers.filter((m) => m.status === 'Active').length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) {
      setError('Full name and email address are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await createTeamMember(uid, {
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        role,
        assignedWarehouse: assignedWarehouse || 'ALL',
        status,
      });
      await onRefresh();
      setFullName('');
      setEmail('');
      setRole('Warehouse Tech');
      setAssignedWarehouse(warehouses[0]?.code || 'ALL');
      setStatus('Active');
      setShowCreate(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add team member.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (member: TeamMember, nextRole: UserRole) => {
    setSubmitting(true);
    try {
      await updateTeamMember(member.id, { role: nextRole });
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleWarehouseChange = async (member: TeamMember, nextWh: string) => {
    setSubmitting(true);
    try {
      await updateTeamMember(member.id, { assignedWarehouse: nextWh });
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusToggle = async (member: TeamMember) => {
    setSubmitting(true);
    try {
      const nextStatus: MemberStatus = member.status === 'Active' ? 'Disabled' : 'Active';
      await updateTeamMember(member.id, { status: nextStatus });
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (member: TeamMember) => {
    setSubmitting(true);
    try {
      await deleteTeamMember(member.id);
      await onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleExport = () => {
    const rows = teamMembers.map((m) => ({
      'Full Name': m.fullName,
      Email: m.email,
      Role: m.role,
      'Assigned Warehouse': m.assignedWarehouse,
      Status: m.status,
      'Allowed Modules': ROLE_ALLOWED_MODULES[m.role].map((mod) => MODULE_LABELS[mod]).join(', '),
    }));
    exportToExcel(rows, 'Team RBAC Directory', `${organization.workspaceCode}_Team_RBAC`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#2A1F38] tracking-tight">
            Team Directory &amp; Role-Based Access Control
          </h1>
          <p className="text-sm text-[#475569] mt-0.5">
            Assign facility-scoped roles and preview the workspace as any role during customer demos or staff training.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#2A1F38] bg-white border border-[#E2E8F0] rounded hover:bg-[#FAF6FF] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded hover:bg-[#3A2A4F] whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Team Member
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Total Staff Accounts</span>
            <Users className="w-4 h-4 text-[#94A3B8]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#2A1F38] tabular-nums">{teamMembers.length}</div>
          <p className="text-xs text-[#64748B] mt-1">{activeCount} active across facilities</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Defined RBAC Roles</span>
            <Shield className="w-4 h-4 text-[#94A3B8]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#2A1F38] tabular-nums">{USER_ROLES.length}</div>
          <p className="text-xs text-[#64748B] mt-1">Module-level permission isolation</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Covered Warehouses</span>
            <UserCheck className="w-4 h-4 text-[#94A3B8]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#2A1F38] tabular-nums">{warehouses.length}</div>
          <p className="text-xs text-[#64748B] mt-1">Multi-site assignment enabled</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Active Preview Role</span>
            <Eye className="w-4 h-4 text-[#4B3862]" />
          </div>
          <div className="mt-2 text-lg font-bold text-[#4B3862] truncate">{activePreviewRole}</div>
          <p className="text-xs text-[#64748B] mt-1">
            {ROLE_ALLOWED_MODULES[activePreviewRole].length} of {ALL_MODULES.length} modules visible
          </p>
        </div>
      </div>

      {/* Interactive Demo Role Preview Switcher */}
      <div className="bg-white border border-[#E2E8F0] rounded p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#2A1F38]">Interactive Role Preview (Training &amp; Demo Mode)</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Select a role below to immediately filter the ERP navigation sidebar and demonstrate least-privilege staff workflows.
            </p>
          </div>
          {activePreviewRole !== 'Admin' && (
            <button
              type="button"
              onClick={() => onSelectPreviewRole('Admin')}
              className="px-3 py-1.5 text-xs font-semibold text-[#2A1F38] bg-[#FAF6FF] border border-[#CBD5E1] rounded hover:bg-[#F1F5F9] whitespace-nowrap shrink-0"
            >
              Restore Admin Access
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {USER_ROLES.map((r) => {
            const isActive = activePreviewRole === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => onSelectPreviewRole(r)}
                className={`px-3 py-1.5 text-xs font-semibold rounded border transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[#2A1F38] text-white border-[#2A1F38]'
                    : 'bg-white text-[#334155] border-[#E2E8F0] hover:border-[#94A3B8]'
                }`}
              >
                {r} ({ROLE_ALLOWED_MODULES[r].length})
              </button>
            );
          })}
        </div>
      </div>

      {/* Staff Directory Table */}
      <div className="bg-white border border-[#E2E8F0] rounded">
        <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#2A1F38]">Staff Assignments</h2>
          <div className="flex items-center gap-2">
            <label htmlFor="rbac-role-filter" className="text-xs text-[#64748B]">
              Filter Role:
            </label>
            <select
              id="rbac-role-filter"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'ALL' | UserRole)}
              className="text-xs border border-[#CBD5E1] rounded px-2.5 py-1.5 bg-white text-[#2A1F38]"
            >
              <option value="ALL">All Roles ({teamMembers.length})</option>
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#FAF6FF] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-2.5 px-4">Staff Member</th>
                <th className="py-2.5 px-4">Email</th>
                <th className="py-2.5 px-4">Assigned Role</th>
                <th className="py-2.5 px-4">Facility Scope</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-sm">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-sm text-[#64748B]">
                    No team members match this filter. Add staff members or load the Australian demo dataset.
                  </td>
                </tr>
              ) : (
                filteredMembers.map((member) => (
                  <tr key={member.id} className="hover:bg-[#FAF6FF]">
                    <td className="py-3 px-4 font-semibold text-[#2A1F38]">{member.fullName}</td>
                    <td className="py-3 px-4 text-xs font-mono text-[#475569]">{member.email}</td>
                    <td className="py-3 px-4">
                      <select
                        value={member.role}
                        disabled={submitting}
                        onChange={(e) => handleRoleChange(member, e.target.value as UserRole)}
                        className="text-xs border border-[#CBD5E1] rounded px-2 py-1 bg-white text-[#2A1F38]"
                      >
                        {USER_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={member.assignedWarehouse}
                        disabled={submitting}
                        onChange={(e) => handleWarehouseChange(member, e.target.value)}
                        className="text-xs font-mono border border-[#CBD5E1] rounded px-2 py-1 bg-white text-[#2A1F38]"
                      >
                        {warehouseOptions.map((code) => (
                          <option key={code} value={code}>
                            {code === 'ALL' ? 'ALL FACILITIES' : code}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          member.status === 'Active'
                            ? 'text-[#047857]'
                            : member.status === 'Invited'
                            ? 'text-[#B45309]'
                            : 'text-[#64748B]'
                        }
                      >
                        {member.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectPreviewRole(member.role)}
                          className="text-xs font-medium text-[#2A1F38] hover:text-[#4B3862] whitespace-nowrap shrink-0"
                        >
                          Preview Role
                        </button>
                        <span className="text-[#CBD5E1]">|</span>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleStatusToggle(member)}
                          className="text-xs font-medium text-[#475569] hover:text-[#2A1F38] whitespace-nowrap shrink-0"
                        >
                          {member.status === 'Active' ? 'Disable' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleDelete(member)}
                          aria-label={`Remove ${member.fullName}`}
                          className="p-1 text-[#64748B] hover:text-[#B91C1C]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Permission Matrix */}
      <div className="bg-white border border-[#E2E8F0] rounded">
        <div className="px-4 py-3 border-b border-[#E2E8F0]">
          <h2 className="text-sm font-semibold text-[#2A1F38]">Module Access Permission Matrix</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Enforced module visibility by role for ITAD compliance segregation of duties.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#FAF6FF] text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                <th className="py-2.5 px-4">ERP Module</th>
                {USER_ROLES.map((r) => (
                  <th key={r} className="py-2.5 px-3 text-center whitespace-nowrap">
                    {r}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-xs">
              {ALL_MODULES.map((mod) => (
                <tr key={mod} className="hover:bg-[#FAF6FF]">
                  <td className="py-2 px-4 font-medium text-[#2A1F38] whitespace-nowrap">
                    {MODULE_LABELS[mod]}
                  </td>
                  {USER_ROLES.map((r) => {
                    const allowed = ROLE_ALLOWED_MODULES[r].includes(mod);
                    return (
                      <td key={r} className="py-2 px-3 text-center">
                        {allowed ? (
                          <Check className="w-4 h-4 text-[#047857] mx-auto" />
                        ) : (
                          <span className="text-[#CBD5E1]">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Member Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-[#2A1F38]/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded w-full max-w-md shadow-xl">
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#2A1F38]">Add Staff Member</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="text-[#64748B] hover:text-[#2A1F38]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-4">
              {error && (
                <div className="p-3 bg-[#EDE6F6] border border-[#FECACA] text-xs text-[#991B1B] rounded">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Emma Gallagher"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Work Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.gallagher@southerncrossecycle.com.au"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">RBAC Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded bg-white"
                  >
                    {USER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Facility Scope</label>
                  <select
                    value={assignedWarehouse}
                    onChange={(e) => setAssignedWarehouse(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded bg-white font-mono"
                  >
                    {warehouseOptions.map((code) => (
                      <option key={code} value={code}>
                        {code === 'ALL' ? 'ALL FACILITIES' : code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Account Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as MemberStatus)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded bg-white"
                >
                  <option value="Active">Active</option>
                  <option value="Invited">Invited</option>
                  <option value="Disabled">Disabled</option>
                </select>
              </div>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-[#475569] bg-white border border-[#CBD5E1] rounded hover:bg-[#FAF6FF]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#4B3862] rounded hover:bg-[#3A2A4F] disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Save Team Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
