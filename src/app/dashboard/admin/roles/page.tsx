'use client';

import React, { useState, useEffect } from 'react';
import {
  Shield,
  Plus,
  XCircle,
  Search,
  Settings,
  ShieldCheck,
  User,
  Truck,
  UserCircle,
  Package,
  FileCheck,
  Check,
  Copy,
  Lock,
  ExternalLink,
} from 'lucide-react';
import api from '../../../../lib/api';
import { useAuth } from '../../../../context/AuthContext';
import {
  DEPARTMENT_PORTALS,
  PERMISSION_DEFINITIONS,
  PermissionKey,
  normalizeRoleName,
} from '../../../../lib/rbac';

interface RoleItem {
  id: number;
  name: string;
  description?: string;
  permissions: PermissionKey[];
  isSuperAdmin?: boolean;
}

export default function AdminRolesPage() {
  const { refreshPermissions } = useAuth();
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Create Role Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [newRolePerms, setNewRolePerms] = useState<PermissionKey[]>(['dashboard.view']);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Edit Permissions Modal
  const [editingRole, setEditingRole] = useState<RoleItem | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editPerms, setEditPerms] = useState<PermissionKey[]>([]);
  const [savingPerms, setSavingPerms] = useState(false);
  const [permMessage, setPermMessage] = useState<string | null>(null);

  const fetchRoles = async () => {
    setLoading(true);
    try {
      const res = await api.get('/admin/roles');
      if (res.data?.success) {
        setRoles(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to fetch roles', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRoles();
  }, []);

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) {
      setError('Role name is required');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const res = await api.post('/admin/roles', {
        name: newRoleName.trim(),
        description: newRoleDesc.trim(),
        permissions: newRolePerms,
      });
      if (res.data?.success) {
        setNewRoleName('');
        setNewRoleDesc('');
        setNewRolePerms(['dashboard.view']);
        setIsModalOpen(false);
        fetchRoles();
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create role');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openPermissionModal = (role: RoleItem) => {
    setEditingRole(role);
    setEditDesc(role.description || '');
    setEditPerms(role.permissions || []);
    setPermMessage(null);
  };

  const togglePermission = (
    list: PermissionKey[],
    setter: React.Dispatch<React.SetStateAction<PermissionKey[]>>,
    key: PermissionKey
  ) => {
    if (list.includes(key)) {
      setter(list.filter((p) => p !== key));
    } else {
      setter([...list, key]);
    }
  };

  const handleSavePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRole) return;
    setSavingPerms(true);
    setPermMessage(null);
    try {
      const res = await api.put('/admin/roles', {
        id: editingRole.id,
        description: editDesc,
        permissions: editPerms,
      });
      if (res.data?.success) {
        await fetchRoles();
        await refreshPermissions();
        setEditingRole(null);
      } else {
        setPermMessage(res.data?.message || 'Failed to update permissions');
      }
    } catch (err: any) {
      setPermMessage(err.response?.data?.message || 'Failed to update permissions');
    } finally {
      setSavingPerms(false);
    }
  };

  const copyPortalLink = (slug: string) => {
    if (typeof window === 'undefined') return;
    const url = `${window.location.origin}/admin/login/${slug}`;
    navigator.clipboard.writeText(url);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(null), 2000);
  };

  const filteredRoles = roles.filter((role) =>
    role.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getRoleIcon = (name: string) => {
    const norm = normalizeRoleName(name);
    if (norm === 'Super Administrator') return <ShieldCheck className="w-5 h-5" />;
    if (norm === 'Main Administrator') return <Shield className="w-5 h-5" />;
    if (norm === 'Prescription Review Team') return <FileCheck className="w-5 h-5" />;
    if (norm === 'Stockist') return <Package className="w-5 h-5" />;
    if (norm === 'Packaging Team') return <Package className="w-5 h-5" />;
    if (norm === 'Dispatch Team') return <Truck className="w-5 h-5" />;
    if (name.toLowerCase().includes('customer')) return <UserCircle className="w-5 h-5" />;
    return <User className="w-5 h-5" />;
  };

  const getRoleColor = (name: string) => {
    const norm = normalizeRoleName(name);
    if (norm === 'Super Administrator') return 'bg-purple-100 text-purple-700 border-purple-200';
    if (norm === 'Main Administrator') return 'bg-rose-100 text-rose-700 border-rose-200';
    if (norm === 'Prescription Review Team') return 'bg-teal-100 text-teal-700 border-teal-200';
    if (norm === 'Stockist') return 'bg-orange-100 text-orange-700 border-orange-200';
    if (norm === 'Packaging Team') return 'bg-amber-100 text-amber-700 border-amber-200';
    if (norm === 'Dispatch Team') return 'bg-blue-100 text-blue-700 border-blue-200';
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  const permissionCategories: Array<'Order Workflow' | 'Department Modules' | 'System Administration'> = [
    'Order Workflow',
    'Department Modules',
    'System Administration',
  ];

  return (
    <div className="p-4 md:p-8 space-y-6">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-3">
            <Shield className="w-8 h-8 text-brand-600" /> Roles & Department Permissions
          </h1>
          <p className="text-slate-500 mt-1 font-medium">
            Configure role-based access for Main Administrator and department teams.
          </p>
        </div>
        <button
          onClick={() => {
            setIsModalOpen(true);
            setError('');
            setNewRoleName('');
            setNewRoleDesc('');
            setNewRolePerms(['dashboard.view']);
          }}
          className="bg-brand-600 text-white px-5 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-brand-700 transition-colors shadow-sm cursor-pointer"
        >
          <Plus className="w-5 h-5" /> Add New Role
        </button>
      </div>

      {/* Department Separate Login Portals Directory */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div>
          <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
            Separate Department Login Portals
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Share each department&apos;s dedicated login link with its team members.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {DEPARTMENT_PORTALS.map((portal) => (
            <div
              key={portal.slug}
              className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-2"
            >
              <div>
                <p className="text-xs font-extrabold text-slate-900">{portal.title}</p>
                <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{portal.subtitle}</p>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                <a
                  href={`/admin/login/${portal.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-bold text-brand-600 hover:underline flex items-center gap-1"
                >
                  Open <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => copyPortalLink(portal.slug)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {copiedSlug === portal.slug ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copy Link
                    </>
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Roles Directory */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
        <div className="p-5 border-b border-slate-100 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-extrabold text-slate-800 text-lg">Roles & Access Matrix ({roles.length})</h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search roles..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-200 transition-all outline-none text-sm font-medium bg-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
          {loading ? (
            <div className="col-span-full py-12 text-center text-slate-500 font-bold">Loading roles...</div>
          ) : filteredRoles.length === 0 ? (
            <div className="col-span-full py-12 text-center text-slate-500 font-bold">
              No roles found matching &quot;{searchTerm}&quot;.
            </div>
          ) : (
            filteredRoles.map((role) => (
              <div
                key={role.id}
                className="group p-5 rounded-2xl border border-slate-200 hover:border-brand-300 hover:shadow-md transition-all flex flex-col justify-between gap-4 bg-white"
              >
                <div className="flex items-start gap-3.5">
                  <div className={`p-3 rounded-xl border shrink-0 ${getRoleColor(role.name)}`}>
                    {getRoleIcon(role.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-slate-900 text-base truncate">{role.name}</h3>
                      <span className="text-[11px] font-bold text-slate-400">#{role.id}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                      {role.description || 'Custom platform role'}
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(role.permissions || []).slice(0, 4).map((pKey) => {
                      const def = PERMISSION_DEFINITIONS.find((d) => d.key === pKey);
                      return (
                        <span
                          key={pKey}
                          className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700"
                        >
                          {def?.label || pKey}
                        </span>
                      );
                    })}
                    {(role.permissions || []).length > 4 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-brand-50 text-brand-700">
                        +{(role.permissions || []).length - 4} more
                      </span>
                    )}
                    {(role.permissions || []).length === 0 && (
                      <span className="text-[11px] text-slate-400 italic">No staff permissions</span>
                    )}
                  </div>

                  {role.isSuperAdmin ? (
                    <div className="w-full py-2 px-3 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 text-xs font-bold flex items-center justify-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" /> Complete System Root Access
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openPermissionModal(role)}
                      className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-brand-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5" /> Configure Permissions ({(role.permissions || []).length})
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Configure Role Permissions Modal */}
      {editingRole && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-2xl shadow-xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-xl font-extrabold text-slate-900">
                  Permissions: {editingRole.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Select exact workflows and modules permitted for this role.
                </p>
              </div>
              <button onClick={() => setEditingRole(null)} className="text-slate-400 hover:text-slate-600 p-1">
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSavePermissions} className="p-6 overflow-y-auto space-y-6 flex-1">
              {permMessage && (
                <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold border border-rose-200">
                  {permMessage}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Role Description</label>
                <input
                  type="text"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-brand-500"
                />
              </div>

              {permissionCategories.map((category) => (
                <div key={category} className="space-y-2.5">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
                    {category}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {PERMISSION_DEFINITIONS.filter((p) => p.category === category).map((perm) => {
                      const checked = editPerms.includes(perm.key);
                      return (
                        <label
                          key={perm.key}
                          className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-2.5 ${
                            checked
                              ? 'bg-brand-50/60 border-brand-300'
                              : 'bg-white border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePermission(editPerms, setEditPerms, perm.key)}
                            className="mt-0.5 accent-brand-600 w-4 h-4 rounded"
                          />
                          <div>
                            <p className="text-xs font-bold text-slate-900">{perm.label}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{perm.description}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="pt-4 flex gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingRole(null)}
                  className="flex-1 px-6 py-3 rounded-xl border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 transition-all"
                >
                  Cancel
                </button>
                <button
                  disabled={savingPerms}
                  type="submit"
                  className="flex-1 px-6 py-3 rounded-xl bg-brand-600 text-white font-bold hover:bg-brand-700 transition-all shadow-sm disabled:opacity-50"
                >
                  {savingPerms ? 'Saving...' : 'Save Permissions'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Role Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] rounded-2xl shadow-xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                <Plus className="w-5 h-5 text-brand-600" /> Create New Role
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors p-1">
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleCreateRole} className="p-6 space-y-5 overflow-y-auto flex-1">
              {error && (
                <div className="p-4 rounded-xl bg-rose-50 text-rose-600 text-sm font-bold border border-rose-200 flex items-center gap-2">
                  <XCircle className="w-4 h-4" /> {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">
                  Role Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="e.g. Stock Verification Team"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-brand-500 focus:ring-4 focus:ring-brand-50 transition-all outline-none font-medium text-slate-700"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Description</label>
                <input
                  type="text"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Short summary of department responsibilities"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-brand-500"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                  Assign Permissions
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PERMISSION_DEFINITIONS.map((perm) => {
                    const checked = newRolePerms.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-2.5 ${
                          checked ? 'bg-brand-50/60 border-brand-300' : 'bg-white border-slate-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePermission(newRolePerms, setNewRolePerms, perm.key)}
                          className="mt-0.5 accent-brand-600 w-4 h-4"
                        />
                        <div>
                          <p className="text-xs font-bold text-slate-900">{perm.label}</p>
                          <p className="text-[11px] text-slate-500">{perm.description}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 flex gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 px-6 py-3 rounded-xl border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 transition-all"
                >
                  Cancel
                </button>
                <button
                  disabled={isSubmitting}
                  type="submit"
                  className="flex-1 px-6 py-3 rounded-xl bg-brand-600 text-white font-bold hover:bg-brand-700 transition-all shadow-sm disabled:opacity-50"
                >
                  {isSubmitting ? 'Creating...' : 'Create Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
