import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  KeyRound,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import {
  AuditLogEntry,
  CmsContent,
  CmsProject,
  UserAccount,
  UserRole,
  WebsiteInquiry,
} from '../types';

interface CmsProps {
  cmsContent: CmsContent;
  projects: CmsProject[];
  inquiries: WebsiteInquiry[];
  role: UserRole;
  isOffline: boolean;
  onUpdateCmsContent: (next: CmsContent) => void;
  onToggleProjectPublish: (id: string) => void;
  onConvertInquiry: (inquiry: WebsiteInquiry) => void;
  onPreviewWebsite: () => void;
}

export const WebsiteCmsView: React.FC<CmsProps> = ({
  cmsContent,
  projects,
  inquiries,
  role,
  isOffline,
  onUpdateCmsContent,
  onToggleProjectPublish,
  onConvertInquiry,
  onPreviewWebsite,
}) => {
  const { t } = useI18n();
  const [draft, setDraft] = useState(cmsContent);
  const [saved, setSaved] = useState(false);
  const canConvert = role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'ACCOUNTANT';

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateCmsContent(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-[#112336] sm:text-xl">
            {t('cms.title')}
          </h1>
          <p className="mt-0.5 text-xs text-[#64788E]">{t('cms.sub')}</p>
        </div>
        <button
          onClick={onPreviewWebsite}
          className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 text-xs font-medium text-[#334B63] hover:border-[#79B3DB] sm:py-1.5"
        >
          {t('cms.liveSite')}
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-12">
        {/* Clean Content Form */}
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-5 lg:col-span-6"
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#112336]">Site Details</h2>
            {saved && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" /> Saved
              </span>
            )}
          </div>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64788E]">Headline</label>
              <input
                value={draft.heroTitle}
                onChange={(e) => setDraft({ ...draft, heroTitle: e.target.value })}
                className="w-full rounded-lg border border-[#E5ECF3] px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64788E]">Phone</label>
                <input
                  value={draft.phone}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className="font-mono-tech w-full rounded-lg border border-[#E5ECF3] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64788E]">Email</label>
                <input
                  value={draft.email}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="font-mono-tech w-full rounded-lg border border-[#E5ECF3] px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>
          <button
            type="submit"
            className="mt-4 rounded-lg bg-[#2E6FA3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79]"
          >
            Publish Changes
          </button>
        </form>

        {/* Clean Projects List */}
        <div className="rounded-xl border border-[#E5ECF3] bg-white p-5 lg:col-span-6">
          <h2 className="mb-3 text-sm font-semibold text-[#112336]">
            Applications ({projects.filter((p) => p.published).length} visible)
          </h2>
          <div className="divide-y divide-[#F1F5F9]">
            {projects.map((p) => (
              <div key={p.id} className="flex items-center justify-between py-2.5 text-xs">
                <div>
                  <div className="font-medium text-[#112336]">{p.title}</div>
                  <div className="text-[11px] text-[#8396A8]">{p.category}</div>
                </div>
                <button
                  onClick={() => onToggleProjectPublish(p.id)}
                  className={`text-xs font-medium ${
                    p.published ? 'text-emerald-700' : 'text-[#94A4B5]'
                  }`}
                >
                  {p.published ? 'Visible' : 'Hidden'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Plain RFQ Table / Mobile Cards */}
      <div className="rounded-xl border border-[#E5ECF3] bg-white">
        <div className="border-b border-[#EEF3F8] px-4 py-3 sm:px-5 sm:py-3.5">
          <h2 className="text-sm font-semibold text-[#112336]">
            RFQ Inbox ({inquiries.length})
          </h2>
        </div>

        {/* Mobile RFQ Cards */}
        <div className="divide-y divide-[#F1F5F9] md:hidden">
          {inquiries.map((inq) => (
            <div key={inq.id} className="space-y-2 p-4 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#112336]">{inq.company}</div>
                  <div className="text-[11px] text-[#8396A8]">{inq.name}</div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    inq.status === 'Converted'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-[#EBF4FB] text-[#1E4E79]'
                  }`}
                >
                  {inq.status}
                </span>
              </div>
              <div className="text-[11px] text-[#546A80]">{inq.service}</div>
              {inq.attachmentName && (
                <div className="font-mono-tech break-all text-[11px] text-[#2E6FA3]">
                  {inq.attachmentName}
                </div>
              )}
              {inq.status !== 'Converted' && (
                <div className="pt-1">
                  {canConvert ? (
                    <button
                      onClick={() => onConvertInquiry(inq)}
                      className="w-full rounded-lg border border-[#DCE5EE] bg-[#FAFBFD] px-3 py-2 font-semibold text-[#1E4E79]"
                    >
                      Convert to Invoice
                    </button>
                  ) : (
                    <span className="text-[#8396A8]">Awaiting Billing</span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#EEF3F8] text-[#64788E]">
              <th className="px-5 py-3 font-medium">Client</th>
              <th className="px-5 py-3 font-medium">Category</th>
              <th className="px-5 py-3 font-medium">Attachment</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {inquiries.map((inq) => (
              <tr key={inq.id} className="hover:bg-[#FAFBFD]">
                <td className="px-5 py-3.5">
                  <div className="font-semibold text-[#112336]">{inq.company}</div>
                  <div className="text-[11px] text-[#8396A8]">{inq.name}</div>
                </td>
                <td className="px-5 py-3.5 text-[#546A80]">{inq.service}</td>
                <td className="font-mono-tech px-5 py-3.5 text-[11px] text-[#2E6FA3]">
                  {inq.attachmentName || '—'}
                </td>
                <td className="px-5 py-3.5 text-[#546A80]">{inq.status}</td>
                <td className="px-5 py-3.5 text-right">
                  {inq.status === 'Converted' ? (
                    <span className="text-emerald-700">Converted</span>
                  ) : canConvert ? (
                    <button
                      onClick={() => onConvertInquiry(inq)}
                      className="rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-[#1E4E79] hover:border-[#79B3DB]"
                    >
                      Convert to Invoice
                    </button>
                  ) : (
                    <span className="text-[#8396A8]">Awaiting Billing</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// STANDALONE FULL-PAGE CHANGE PASSWORD VIEW (FOR ALL 5 ROLES, ZERO MODALS)
// ============================================================================
interface ChangePassProps {
  userEmail: string;
  onBack: () => void;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<string | null>;
}

export const ChangePasswordPage: React.FC<ChangePassProps> = ({
  userEmail,
  onBack,
  onChangePassword,
}) => {
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setBusy(true);
    const err = await onChangePassword(currentPassword, newPassword);
    setBusy(false);
    if (err) {
      setError(err);
    } else {
      onBack();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 border-b border-[#E5ECF3] pb-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('inv.back')}
        </button>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#112336]">
            {t('users.changePass')}
          </h1>
          <p className="font-mono-tech text-xs text-[#64788E]">{userEmail}</p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="max-w-xl rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6"
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
              Current Password *
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
              New Password (min. 8 characters) *
            </label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
              Confirm New Password *
            </label>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
            />
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <div className="mt-6 flex justify-end gap-2.5 border-t border-[#EEF3F8] pt-4">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-[#DCE5EE] px-4 py-2 text-xs font-medium text-[#546A80]"
          >
            {t('inv.cancel')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#2E6FA3] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79] disabled:opacity-60"
          >
            {busy ? 'Updating...' : t('users.changePass')}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// USERS, ROLES & AUDIT LOG VIEW
// ============================================================================
interface RolesProps {
  currentRole: UserRole;
  currentUserId?: string;
  currentUserEmail?: string;
  users: UserAccount[];
  auditLogs: AuditLogEntry[];
  isOffline: boolean;
  onCreateUser: (data: {
    fullName: string;
    email: string;
    password: string;
    title: string;
    role: UserRole;
  }) => Promise<string | null>;
  onUpdateUser: (
    userId: string,
    data: {
      fullName: string;
      email: string;
      title: string;
      role: UserRole;
      isActive: boolean;
      password?: string;
    }
  ) => Promise<string | null>;
  onDeleteUser: (userId: string) => void;
  onToggleUser: (userId: string) => void;
  onOpenChangePassword: () => void;
  onVerifyAuditChain: () => Promise<{
    valid: boolean;
    totalEntries: number;
    chainedEntries: number;
    lastSeq?: number;
    reason?: string;
  } | null>;
  onExportAuditCsv: (category?: string) => void;
}

export const RolesAndAuditView: React.FC<RolesProps> = ({
  currentRole,
  currentUserId,
  users,
  auditLogs,
  isOffline,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onToggleUser,
  onOpenChangePassword,
  onVerifyAuditChain,
  onExportAuditCsv,
}) => {
  const { t } = useI18n();
  const [userFormMode, setUserFormMode] = useState<'none' | 'create' | 'edit'>('none');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);
  const [auditCategory, setAuditCategory] = useState<string>('ALL');
  const [auditSearch, setAuditSearch] = useState<string>('');
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [chainReport, setChainReport] = useState<{
    valid: boolean;
    totalEntries: number;
    chainedEntries: number;
    lastSeq?: number;
    reason?: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [userForm, setUserForm] = useState({
    fullName: '',
    email: '',
    password: '',
    title: 'Workshop Staff',
    role: 'DESIGNER' as UserRole,
    isActive: true,
  });

  const isSuperAdmin = currentRole === 'SUPER_ADMIN';

  const openCreateUser = () => {
    setFormError(null);
    setEditingUserId(null);
    setUserForm({
      fullName: '',
      email: '',
      password: '',
      title: 'Workshop Staff',
      role: 'DESIGNER',
      isActive: true,
    });
    setUserFormMode('create');
  };

  const openEditUser = (u: UserAccount) => {
    setFormError(null);
    setEditingUserId(u.id);
    setUserForm({
      fullName: u.fullName,
      email: u.email,
      password: '',
      title: u.title,
      role: u.role,
      isActive: u.isActive,
    });
    setUserFormMode('edit');
  };

  const handleUserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (userFormMode === 'create' && userForm.password.length < 8) {
      setFormError('Password must be at least 8 characters.');
      return;
    }
    if (userFormMode === 'edit' && userForm.password && userForm.password.length < 8) {
      setFormError('New password must be at least 8 characters (or leave blank to keep current).');
      return;
    }

    setBusy(true);
    let err: string | null = null;
    if (userFormMode === 'edit' && editingUserId) {
      err = await onUpdateUser(editingUserId, {
        fullName: userForm.fullName.trim(),
        email: userForm.email.trim(),
        title: userForm.title.trim(),
        role: userForm.role,
        isActive: userForm.isActive,
        password: userForm.password || undefined,
      });
    } else {
      err = await onCreateUser({
        fullName: userForm.fullName.trim(),
        email: userForm.email.trim(),
        password: userForm.password,
        title: userForm.title.trim(),
        role: userForm.role,
      });
    }
    setBusy(false);

    if (err) {
      setFormError(err);
    } else {
      setUserFormMode('none');
      setEditingUserId(null);
    }
  };

  // FULL PAGE: ADD OR EDIT USER ACCOUNT (SUPER_ADMIN ONLY, ZERO MODALS)
  if (userFormMode !== 'none' && isSuperAdmin) {
    const isEdit = userFormMode === 'edit';
    const isSelf = editingUserId === currentUserId;
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3 border-b border-[#E5ECF3] pb-4">
          <button
            type="button"
            onClick={() => {
              setUserFormMode('none');
              setEditingUserId(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#475D73] hover:border-[#79B3DB]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('inv.back')}
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#112336]">
              {isEdit ? t('users.edit') : t('users.create')}
            </h1>
            <p className="text-xs text-[#64788E]">
              {isEdit
                ? 'Update staff login profile, assigned role, or reset password.'
                : 'Provision a staff login with role-based access control.'}
            </p>
          </div>
        </div>

        <form
          onSubmit={handleUserSubmit}
          className="max-w-2xl rounded-xl border border-[#E5ECF3] bg-white p-4 sm:p-6"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Full Name *
              </label>
              <input
                required
                value={userForm.fullName}
                onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
                placeholder="Hamza Qureshi"
                className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Job Title
              </label>
              <input
                required
                value={userForm.title}
                onChange={(e) => setUserForm({ ...userForm, title: e.target.value })}
                placeholder="CAD Nesting Engineer"
                className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                Work Email *
              </label>
              <input
                type="email"
                required
                value={userForm.email}
                onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                placeholder="hamza@qaswafabrications.com"
                className="font-mono-tech w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                System Role *
              </label>
              <select
                value={userForm.role}
                disabled={isSelf}
                onChange={(e) => setUserForm({ ...userForm, role: e.target.value as UserRole })}
                className="w-full rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none disabled:bg-[#F5F8FB]"
              >
                <option value="ADMIN">Admin</option>
                <option value="ACCOUNTANT">Accountant</option>
                <option value="DESIGNER">Designer</option>
                <option value="MACHINE_OPERATOR">Machine Operator</option>
                <option value="SUPER_ADMIN">Super Admin</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-[#546A80]">
                {isEdit
                  ? 'Reset Password (Optional — leave blank to keep existing)'
                  : 'Initial Password (min. 8 characters) *'}
              </label>
              <input
                type="password"
                required={!isEdit}
                minLength={isEdit ? undefined : 8}
                autoComplete="new-password"
                value={userForm.password}
                onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                placeholder={isEdit ? 'Leave blank to keep current password' : 'Strong initial password...'}
                className="w-full rounded-lg border border-[#DCE5EE] px-3.5 py-2.5 text-sm focus:border-[#4F94C4] focus:outline-none"
              />
            </div>
          </div>

          {formError && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {formError}
            </div>
          )}

          <div className="mt-6 flex justify-end gap-2.5 border-t border-[#EEF3F8] pt-4">
            <button
              type="button"
              onClick={() => {
                setUserFormMode('none');
                setEditingUserId(null);
              }}
              className="rounded-lg border border-[#DCE5EE] px-4 py-2 text-xs font-medium text-[#546A80]"
            >
              {t('inv.cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#2E6FA3] px-5 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79] disabled:opacity-60"
            >
              {busy ? 'Saving...' : isEdit ? t('inv.save') : t('users.create')}
            </button>
          </div>
        </form>
      </div>
    );
  }

  const matrix = [
    {
      module: 'Website CMS & RFQs',
      SUPER_ADMIN: 'Full',
      ADMIN: 'Full',
      ACCOUNTANT: 'View',
      DESIGNER: 'RFQs & Portfolio',
      MACHINE_OPERATOR: '—',
    },
    {
      module: 'Staff Directory',
      SUPER_ADMIN: 'Full',
      ADMIN: 'Manage',
      ACCOUNTANT: 'View',
      DESIGNER: 'Self',
      MACHINE_OPERATOR: 'Self',
    },
    {
      module: 'Documents & CAD Drawings',
      SUPER_ADMIN: 'Full',
      ADMIN: 'Full',
      ACCOUNTANT: 'PO / Financial',
      DESIGNER: 'Upload & Queue CAD',
      MACHINE_OPERATOR: 'Approved CAD',
    },
    {
      module: 'Basic Rates & Invoicing',
      SUPER_ADMIN: 'Full + Confirm',
      ADMIN: 'Rates + Confirm',
      ACCOUNTANT: 'Create & Record',
      DESIGNER: '—',
      MACHINE_OPERATOR: '—',
    },
    {
      module: 'CypCut Machine Queue',
      SUPER_ADMIN: 'Full + Override',
      ADMIN: 'Queue & Manage',
      ACCOUNTANT: 'View',
      DESIGNER: 'Queue CAD Jobs',
      MACHINE_OPERATOR: 'Open Released Only',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#112336]">{t('users.title')}</h1>
          <p className="mt-0.5 text-xs text-[#64788E]">Active role: {currentRole}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenChangePassword}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3.5 py-2 text-xs font-medium text-[#334B63] hover:border-[#79B3DB]"
          >
            <KeyRound className="h-3.5 w-3.5 text-[#4F94C4]" />
            {t('users.changePass')}
          </button>
          {isSuperAdmin && (
            <button
              onClick={openCreateUser}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E6FA3] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E4E79]"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('users.create')}
            </button>
          )}
        </div>
      </div>

      {/* User Accounts Table / Mobile Cards (Add, Edit, Toggle, Delete) */}
      <div className="rounded-xl border border-[#E5ECF3] bg-white">
        <div className="border-b border-[#EEF3F8] px-4 py-3 sm:px-5 sm:py-3.5">
          <h2 className="text-sm font-semibold text-[#112336]">
            Staff User Accounts ({users.length})
          </h2>
        </div>

        {/* Mobile User Cards */}
        <div className="divide-y divide-[#F1F5F9] md:hidden">
          {users.map((u) => (
            <div key={u.id} className="space-y-2.5 p-4 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[#112336]">{u.fullName}</div>
                  <div className="text-[11px] text-[#8396A8]">{u.title}</div>
                  <div className="font-mono-tech mt-0.5 break-all text-[11px] text-[#475D73]">
                    {u.email}
                  </div>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {u.isActive ? (
                    <UserCheck className="h-3 w-3" />
                  ) : (
                    <UserX className="h-3 w-3" />
                  )}
                  {u.isActive ? 'Active' : 'Disabled'}
                </span>
              </div>
              <div className="font-mono-tech text-[11px] font-medium text-[#2E6FA3]">
                {u.role}
              </div>
              {isSuperAdmin && (
                <div className="flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-2.5">
                  <button
                    type="button"
                    onClick={() => openEditUser(u)}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-2 font-medium text-[#475D73]"
                  >
                    <Pencil className="h-3 w-3" />
                    {t('common.edit')}
                  </button>
                  {u.id === currentUserId ? (
                    <span className="px-2 text-[#8396A8]">Current</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onToggleUser(u.id)}
                        className="rounded-lg border border-[#DCE5EE] bg-white px-3 py-2 font-medium text-[#546A80]"
                      >
                        {u.isActive ? 'Disable' : 'Activate'}
                      </button>
                      {confirmDeleteUserId === u.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteUser(u.id);
                              setConfirmDeleteUserId(null);
                            }}
                            className="rounded-lg bg-rose-600 px-3 py-2 font-semibold text-white"
                          >
                            {t('common.confirmDelete')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUserId(null)}
                            className="rounded-lg border border-[#DCE5EE] px-2.5 py-2 text-[#64788E]"
                          >
                            {t('inv.cancel')}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteUserId(u.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-2 font-medium text-rose-700"
                        >
                          <Trash2 className="h-3 w-3" />
                          {t('common.delete')}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-start text-xs">
          <thead>
            <tr className="border-b border-[#EEF3F8] text-[#64788E]">
              <th className="px-5 py-3 font-medium">User</th>
              <th className="px-5 py-3 font-medium">Email</th>
              <th className="px-5 py-3 font-medium">Role</th>
              <th className="px-5 py-3 font-medium">Status</th>
              {isSuperAdmin && <th className="px-5 py-3 text-end font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-[#FAFBFD]">
                <td className="px-5 py-3">
                  <div className="font-semibold text-[#112336]">{u.fullName}</div>
                  <div className="text-[11px] text-[#8396A8]">{u.title}</div>
                </td>
                <td className="font-mono-tech px-5 py-3 text-[#475D73]">{u.email}</td>
                <td className="font-mono-tech px-5 py-3 text-[11px] font-medium text-[#2E6FA3]">
                  {u.role}
                </td>
                <td className="px-5 py-3">
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      u.isActive ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {u.isActive ? (
                      <UserCheck className="h-3.5 w-3.5" />
                    ) : (
                      <UserX className="h-3.5 w-3.5" />
                    )}
                    {u.isActive ? 'Active' : 'Disabled'}
                  </span>
                </td>
                {isSuperAdmin && (
                  <td className="px-5 py-3 text-end">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditUser(u)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-[#475D73] hover:border-[#79B3DB] hover:text-[#112336]"
                      >
                        <Pencil className="h-3 w-3" />
                        {t('common.edit')}
                      </button>
                      {u.id === currentUserId ? (
                        <span className="px-1 text-[#8396A8]">Current</span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onToggleUser(u.id)}
                            className="rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-[#546A80] hover:border-[#79B3DB] hover:text-[#112336]"
                          >
                            {u.isActive ? 'Disable' : 'Activate'}
                          </button>
                          {confirmDeleteUserId === u.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteUser(u.id);
                                  setConfirmDeleteUserId(null);
                                }}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white hover:bg-rose-700"
                              >
                                {t('common.confirmDelete')}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteUserId(null)}
                                className="rounded-lg border border-[#DCE5EE] px-2 py-1 text-[#64788E]"
                              >
                                {t('inv.cancel')}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(u.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE5EE] bg-white px-2.5 py-1 font-medium text-rose-700 hover:border-rose-300 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              {t('common.delete')}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {/* RBAC Matrix — Mobile Cards */}
      <div className="space-y-2.5 md:hidden">
        <div className="px-0.5 text-xs font-semibold text-[#112336]">Role Access Matrix</div>
        {matrix.map((row) => (
          <div
            key={row.module}
            className="rounded-xl border border-[#E5ECF3] bg-white p-3.5 text-xs shadow-2xs"
          >
            <div className="font-semibold text-[#112336]">{row.module}</div>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-lg bg-[#F2F8FC] px-2.5 py-1.5">
                <div className="text-[10px] text-[#64788E]">Super Admin</div>
                <div className="font-semibold text-[#1E4E79]">{row.SUPER_ADMIN}</div>
              </div>
              <div className="rounded-lg bg-[#FAFBFD] px-2.5 py-1.5">
                <div className="text-[10px] text-[#64788E]">Admin</div>
                <div className="font-medium text-[#334B63]">{row.ADMIN}</div>
              </div>
              <div className="rounded-lg bg-[#FAFBFD] px-2.5 py-1.5">
                <div className="text-[10px] text-[#64788E]">Accountant</div>
                <div className="font-medium text-[#334B63]">{row.ACCOUNTANT}</div>
              </div>
              <div className="rounded-lg bg-[#FAFBFD] px-2.5 py-1.5">
                <div className="text-[10px] text-[#64788E]">Designer</div>
                <div className="font-medium text-[#334B63]">{row.DESIGNER}</div>
              </div>
              <div className="col-span-2 rounded-lg bg-[#FAFBFD] px-2.5 py-1.5">
                <div className="text-[10px] text-[#64788E]">Machine Operator</div>
                <div className="font-medium text-[#334B63]">{row.MACHINE_OPERATOR}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* RBAC Matrix — Desktop Table */}
      <div className="hidden overflow-x-auto rounded-xl border border-[#E5ECF3] bg-white md:block">
        <table className="w-full min-w-[600px] text-left text-xs">
          <thead>
            <tr className="border-b border-[#EEF3F8] text-[#64788E]">
              <th className="px-5 py-3 font-medium">Module</th>
              <th className="px-5 py-3 font-medium">Super Admin</th>
              <th className="px-5 py-3 font-medium">Admin</th>
              <th className="px-5 py-3 font-medium">Accountant</th>
              <th className="px-5 py-3 font-medium">Designer</th>
              <th className="px-5 py-3 font-medium">Machine Operator</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {matrix.map((row) => (
              <tr key={row.module}>
                <td className="px-5 py-3 font-medium text-[#112336]">{row.module}</td>
                <td className="px-5 py-3 font-medium text-[#2E6FA3]">{row.SUPER_ADMIN}</td>
                <td className="px-5 py-3 text-[#546A80]">{row.ADMIN}</td>
                <td className="px-5 py-3 text-[#546A80]">{row.ACCOUNTANT}</td>
                <td className="px-5 py-3 text-[#546A80]">{row.DESIGNER}</td>
                <td className="px-5 py-3 text-[#546A80]">{row.MACHINE_OPERATOR}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Immutable Forensic Audit Trail */}
      {(() => {
        const filteredLogs = auditLogs.filter((log) => {
          const cat = log.category || 'SYSTEM';
          if (auditCategory !== 'ALL' && cat !== auditCategory) return false;
          if (auditSearch.trim()) {
            const q = auditSearch.toLowerCase();
            return (
              log.action.toLowerCase().includes(q) ||
              log.target.toLowerCase().includes(q) ||
              log.actor.toLowerCase().includes(q) ||
              (log.eventCode || '').toLowerCase().includes(q)
            );
          }
          return true;
        });

        return (
          <div className="rounded-xl border border-[#E5ECF3] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF3F8] px-4 py-3.5 sm:px-5 sm:py-4">
              <div>
                <h2 className="text-sm font-semibold text-[#112336]">
                  Immutable Audit Trail ({filteredLogs.length})
                </h2>
                <p className="mt-0.5 text-[11px] text-[#64788E]">
                  SHA-256 hash-chained in PostgreSQL and mirrored to append-only disk logs with before/after financial diffs.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={verifyingChain}
                  onClick={async () => {
                    setVerifyingChain(true);
                    const report = await onVerifyAuditChain();
                    setChainReport(report);
                    setVerifyingChain(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#1E4E79] hover:border-[#79B3DB] disabled:opacity-50"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-[#2E6FA3]" />
                  {verifyingChain ? 'Verifying...' : 'Verify SHA-256 Chain'}
                </button>
                <button
                  type="button"
                  onClick={() => onExportAuditCsv(auditCategory)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5EE] bg-white px-3 py-1.5 text-xs font-medium text-[#334B63] hover:border-[#79B3DB]"
                >
                  <Download className="h-3.5 w-3.5 text-[#4F94C4]" />
                  Export CSV
                </button>
              </div>
            </div>

            {chainReport && (
              <div
                className={`flex items-center justify-between gap-2 border-b px-5 py-2.5 text-xs ${
                  chainReport.valid
                    ? 'border-emerald-100 bg-emerald-50/70 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                <div className="flex items-center gap-2 font-medium">
                  {chainReport.valid ? (
                    <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <span>
                    {chainReport.valid
                      ? `Cryptographic chain verified — ${chainReport.chainedEntries} hash-chained record(s) intact (0 tampering detected).`
                      : `Integrity alert: ${chainReport.reason}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setChainReport(null)}
                  className="text-[11px] underline opacity-80"
                >
                  Dismiss
                </button>
              </div>
            )}

            <div className="flex flex-col gap-3 border-b border-[#EEF3F8] bg-[#FAFBFD] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="no-scrollbar flex gap-1 overflow-x-auto pb-0.5">
                {[
                  { id: 'ALL', label: 'All' },
                  { id: 'FINANCE', label: 'Finance & Payments' },
                  { id: 'INVOICE', label: 'Invoices & Quotes' },
                  { id: 'RATE_CARD', label: 'Rates' },
                  { id: 'CYPCUT', label: 'CypCut' },
                  { id: 'AUTH', label: 'Auth' },
                  { id: 'USERS', label: 'Users' },
                ].map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setAuditCategory(pill.id)}
                    className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-[11px] font-medium transition sm:py-1 ${
                      auditCategory === pill.id
                        ? 'bg-[#EBF4FB] font-semibold text-[#1E4E79]'
                        : 'text-[#64788E] hover:text-[#112336]'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="absolute top-2.5 start-2.5 h-3.5 w-3.5 text-[#94A4B5] sm:top-2" />
                <input
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search invoice, actor, event..."
                  className="w-full rounded-lg border border-[#E5ECF3] bg-white py-1.5 pe-3 ps-8 text-xs focus:border-[#79B3DB] focus:outline-none sm:py-1"
                />
              </div>
            </div>

            {/* Mobile Audit Trail Cards */}
            <div className="divide-y divide-[#F1F5F9] md:hidden">
              {filteredLogs.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[#8396A8]">
                  No audit entries match the current filter.
                </div>
              ) : (
                filteredLogs.map((log) => {
                  const isExpanded = expandedAuditId === log.id;
                  const hasDetails = Boolean(
                    log.beforeState || log.afterState || log.entryHash || log.ipAddress
                  );
                  const sevDot =
                    log.severity === 'critical'
                      ? 'bg-rose-500'
                      : log.severity === 'warning'
                      ? 'bg-amber-500'
                      : log.severity === 'success'
                      ? 'bg-emerald-500'
                      : 'bg-[#79B3DB]';

                  return (
                    <div key={log.id} className="text-xs">
                      <div
                        onClick={() =>
                          hasDetails && setExpandedAuditId(isExpanded ? null : log.id)
                        }
                        className={`space-y-1.5 p-3.5 ${hasDetails ? 'cursor-pointer active:bg-[#FAFBFD]' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded bg-[#F5F8FB] px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-[#334B63]">
                            <span className={`h-1.5 w-1.5 rounded-full ${sevDot}`} />
                            {log.category || 'SYSTEM'}
                          </span>
                          <span className="font-mono-tech text-[10px] text-[#8396A8]">
                            {log.timestamp}
                            {log.seq ? ` · #${log.seq}` : ''}
                          </span>
                        </div>
                        <div className="text-[#112336]">{log.action}</div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#64788E]">
                            {log.actor} ·{' '}
                            <span className="font-mono-tech text-[#2E6FA3]">{log.target}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono-tech font-semibold text-[#112336]">
                            {typeof log.amountPkr === 'number'
                              ? `PKR ${log.amountPkr.toLocaleString()}`
                              : ''}
                            {hasDetails &&
                              (isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5 text-[#94A4B5]" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-[#94A4B5]" />
                              ))}
                          </span>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="space-y-2.5 border-t border-[#EEF3F8] bg-[#FAFBFD] px-3.5 py-3 text-[11px]">
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#546A80]">
                            <span>
                              <strong className="text-[#112336]">Event:</strong>{' '}
                              <span className="font-mono-tech">{log.eventCode || 'GENERAL'}</span>
                            </span>
                            {log.actorEmail && (
                              <span className="break-all">
                                <strong className="text-[#112336]">Email:</strong>{' '}
                                <span className="font-mono-tech">{log.actorEmail}</span>
                              </span>
                            )}
                            {log.entryHash && (
                              <span>
                                <strong className="text-[#112336]">SHA-256:</strong>{' '}
                                <span className="font-mono-tech text-[#2E6FA3]">
                                  {log.entryHash.slice(0, 16)}…
                                </span>
                              </span>
                            )}
                          </div>
                          {log.beforeState && (
                            <div className="rounded-lg border border-[#E5ECF3] bg-white p-2.5">
                              <div className="mb-1 font-semibold text-[#64788E]">Before State</div>
                              <pre className="font-mono-tech max-h-40 overflow-auto whitespace-pre-wrap text-[10px] text-[#475D73]">
                                {JSON.stringify(log.beforeState, null, 2)}
                              </pre>
                            </div>
                          )}
                          {log.afterState && (
                            <div className="rounded-lg border border-[#E5ECF3] bg-white p-2.5">
                              <div className="mb-1 font-semibold text-[#1E4E79]">After State</div>
                              <pre className="font-mono-tech max-h-40 overflow-auto whitespace-pre-wrap text-[10px] text-[#112336]">
                                {JSON.stringify(log.afterState, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-[#EEF3F8] text-[#64788E]">
                  <th className="w-8 px-3 py-2.5" />
                  <th className="px-3 py-2.5 font-medium">Time &amp; Seq</th>
                  <th className="px-3 py-2.5 font-medium">Category</th>
                  <th className="px-3 py-2.5 font-medium">Actor</th>
                  <th className="px-3 py-2.5 font-medium">Action</th>
                  <th className="px-3 py-2.5 text-end font-medium">Amount</th>
                  <th className="px-5 py-2.5 text-end font-medium">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-6 text-center text-xs text-[#8396A8]">
                      No audit entries match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => {
                    const isExpanded = expandedAuditId === log.id;
                    const hasDetails = Boolean(
                      log.beforeState || log.afterState || log.entryHash || log.ipAddress
                    );
                    const sevDot =
                      log.severity === 'critical'
                        ? 'bg-rose-500'
                        : log.severity === 'warning'
                        ? 'bg-amber-500'
                        : log.severity === 'success'
                        ? 'bg-emerald-500'
                        : 'bg-[#79B3DB]';

                    return (
                      <React.Fragment key={log.id}>
                        <tr
                          onClick={() =>
                            hasDetails && setExpandedAuditId(isExpanded ? null : log.id)
                          }
                          className={`${hasDetails ? 'cursor-pointer hover:bg-[#FAFBFD]' : ''}`}
                        >
                          <td className="px-3 py-3 text-[#94A4B5]">
                            {hasDetails &&
                              (isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              ))}
                          </td>
                          <td className="font-mono-tech whitespace-nowrap px-3 py-3 text-[11px] text-[#8396A8]">
                            <div>{log.timestamp}</div>
                            {log.seq ? (
                              <div className="text-[10px] text-[#94A4B5]">#{log.seq}</div>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <span className="inline-flex items-center gap-1.5 rounded bg-[#F5F8FB] px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-[#334B63]">
                              <span className={`h-1.5 w-1.5 rounded-full ${sevDot}`} />
                              {log.category || 'SYSTEM'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">
                            <div className="font-medium text-[#112336]">{log.actor}</div>
                            <div className="font-mono-tech text-[10px] text-[#8396A8]">
                              {log.role}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-[#475D73]">{log.action}</td>
                          <td className="font-mono-tech whitespace-nowrap px-3 py-3 text-end font-semibold text-[#112336]">
                            {typeof log.amountPkr === 'number'
                              ? `PKR ${log.amountPkr.toLocaleString()}`
                              : '—'}
                          </td>
                          <td className="font-mono-tech whitespace-nowrap px-5 py-3 text-end text-[11px] text-[#2E6FA3]">
                            {log.target}
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-[#FAFBFD]">
                            <td colSpan={7} className="px-6 py-4">
                              <div className="space-y-3 text-[11px]">
                                <div className="flex flex-wrap gap-x-6 gap-y-1 text-[#546A80]">
                                  <span>
                                    <strong className="text-[#112336]">Event:</strong>{' '}
                                    <span className="font-mono-tech">{log.eventCode || 'GENERAL'}</span>
                                  </span>
                                  {log.actorEmail && (
                                    <span>
                                      <strong className="text-[#112336]">Email:</strong>{' '}
                                      <span className="font-mono-tech">{log.actorEmail}</span>
                                    </span>
                                  )}
                                  {log.ipAddress && (
                                    <span>
                                      <strong className="text-[#112336]">IP:</strong>{' '}
                                      <span className="font-mono-tech">{log.ipAddress}</span>
                                    </span>
                                  )}
                                  {log.entryHash && (
                                    <span className="truncate">
                                      <strong className="text-[#112336]">SHA-256:</strong>{' '}
                                      <span className="font-mono-tech text-[#2E6FA3]">
                                        {log.entryHash.slice(0, 24)}…
                                      </span>
                                    </span>
                                  )}
                                </div>

                                {(log.beforeState || log.afterState) && (
                                  <div className="grid gap-3 md:grid-cols-2">
                                    {log.beforeState && (
                                      <div className="rounded-lg border border-[#E5ECF3] bg-white p-3">
                                        <div className="mb-1.5 font-semibold text-[#64788E]">
                                          Before State
                                        </div>
                                        <pre className="font-mono-tech max-h-48 overflow-auto whitespace-pre-wrap text-[10px] text-[#475D73]">
                                          {JSON.stringify(log.beforeState, null, 2)}
                                        </pre>
                                      </div>
                                    )}
                                    {log.afterState && (
                                      <div className="rounded-lg border border-[#E5ECF3] bg-white p-3">
                                        <div className="mb-1.5 font-semibold text-[#1E4E79]">
                                          After State
                                        </div>
                                        <pre className="font-mono-tech max-h-48 overflow-auto whitespace-pre-wrap text-[10px] text-[#112336]">
                                          {JSON.stringify(log.afterState, null, 2)}
                                        </pre>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
