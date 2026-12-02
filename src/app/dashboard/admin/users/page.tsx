'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Search,
  Plus,
  Edit,
  Trash2,
  X,
  Eye,
  EyeOff,
  Briefcase,
  UserCheck,
  ShieldCheck,
  Calendar,
  Filter,
  Power,
} from 'lucide-react';
import api from '../../../../lib/api';
import toast from 'react-hot-toast';
import Pagination from '../../../../components/admin/Pagination';
import Swal from 'sweetalert2';
import ExportButtons from '@/components/admin/ExportButtons';
import { ExportFormat, exportRows } from '@/lib/exportUtils';
import { useAuth } from '@/context/AuthContext';
import {
  PERMISSION_DEFINITIONS,
  EMPLOYEE_DEPARTMENTS,
  PermissionKey,
  normalizeRoleName,
  isStaffRole,
  isSuperAdminRole,
  resolveRolePermissions,
  getDepartmentForRole,
} from '../../../../lib/rbac';

interface AccountUser {
  id: number;
  name: string;
  email: string;
  phone: string;
  roleId: number;
  role?: { id: number; name: string; description?: string; permissions?: string | string[] };
  status: string;
  createdAt: string;
  userType?: 'employee' | 'customer';
  canonicalRole?: string;
  department?: string;
  permissions?: PermissionKey[];
  responsibilities?: Array<{ key: PermissionKey; label: string }>;
}

type UserTypeTab = 'all' | 'customer' | 'employee';

export default function AdminUsersPage() {
  const { isSuperAdmin } = useAuth();

  const [users, setUsers] = useState<AccountUser[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [activeTab, setActiveTab] = useState<UserTypeTab>('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [responsibilityFilter, setResponsibilityFilter] = useState('all');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | '7d' | 'month' | 'custom'>('all');
  const [registeredFrom, setRegisteredFrom] = useState('');
  const [registeredTo, setRegisteredTo] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editUser, setEditUser] = useState<AccountUser | null>(null);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    roleId: '',
    status: 'Active',
  });

  const fetchData = async () => {
    setLoading(true);
    try {
      const [usersRes, rolesRes] = await Promise.all([
        api.get('/admin/users'),
        api.get('/admin/roles'),
      ]);
      if (usersRes.data?.success) {
        setUsers(usersRes.data.data || []);
      }
      if (rolesRes.data?.success) {
        setRoles(rolesRes.data.data || []);
      }
    } catch {
      toast.error('Failed to load users and roles');
    } finally {
      setLoading(false);
    }
  };

  const fetchUsersOnly = async () => {
    try {
      const res = await api.get('/admin/users');
      if (res.data?.success) setUsers(res.data.data || []);
    } catch {}
  };

  useEffect(() => {
    fetchData();
  }, []);

  const enrichedUsers = useMemo(() => {
    return users.map((u) => {
      const roleObj = u.role || roles.find((r) => r.id === u.roleId);
      const rawRoleName = roleObj?.name || 'Customer';
      const permissions =
        u.permissions || resolveRolePermissions(rawRoleName, roleObj?.permissions);
      const userType: 'employee' | 'customer' =
        u.userType || (isStaffRole(rawRoleName) ? 'employee' : 'customer');
      const canonicalRole = u.canonicalRole || normalizeRoleName(rawRoleName);
      const department = u.department || getDepartmentForRole(rawRoleName, permissions);
      const defMap = new Map(PERMISSION_DEFINITIONS.map((p) => [p.key, p.label]));
      const responsibilities =
        u.responsibilities ||
        permissions.map((key) => ({ key, label: defMap.get(key) || key }));

      return {
        ...u,
        role: roleObj,
        rawRoleName,
        userType,
        canonicalRole,
        department,
        permissions,
        responsibilities,
      };
    });
  }, [users, roles]);

  const counts = useMemo(() => {
    const customers = enrichedUsers.filter((u) => u.userType === 'customer').length;
    const employees = enrichedUsers.filter((u) => u.userType === 'employee').length;
    const active = enrichedUsers.filter(
      (u) => String(u.status || 'active').toLowerCase() === 'active'
    ).length;
    return { total: enrichedUsers.length, customers, employees, active };
  }, [enrichedUsers]);

  const staffRoles = useMemo(
    () => roles.filter((r) => isStaffRole(r.name)),
    [roles]
  );
  const customerRoles = useMemo(
    () => roles.filter((r) => !isStaffRole(r.name)),
    [roles]
  );

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();

    return enrichedUsers.filter((u) => {
      if (activeTab === 'customer' && u.userType !== 'customer') return false;
      if (activeTab === 'employee' && u.userType !== 'employee') return false;

      if (q) {
        const haystacks = [
          u.name || '',
          u.email || '',
          u.phone || '',
          String(u.id),
          `#${u.id}`,
          u.rawRoleName,
          u.department,
        ];
        if (!haystacks.some((h) => h.toLowerCase().includes(q))) return false;
      }

      if (statusFilter !== 'all') {
        if (String(u.status || 'active').toLowerCase() !== statusFilter) return false;
      }

      if (activeTab !== 'customer') {
        if (departmentFilter !== 'all' && u.department !== departmentFilter) return false;
        if (roleFilter !== 'all' && String(u.roleId) !== roleFilter) return false;
        if (
          responsibilityFilter !== 'all' &&
          !u.permissions.includes(responsibilityFilter as PermissionKey)
        ) {
          return false;
        }
      }

      const created = new Date(u.createdAt);
      if (datePreset === 'today') {
        if (created.toDateString() !== now.toDateString()) return false;
      } else if (datePreset === '7d') {
        const start = new Date(now);
        start.setDate(start.getDate() - 7);
        start.setHours(0, 0, 0, 0);
        if (created < start) return false;
      } else if (datePreset === 'month') {
        if (
          created.getMonth() !== now.getMonth() ||
          created.getFullYear() !== now.getFullYear()
        ) {
          return false;
        }
      } else if (datePreset === 'custom') {
        if (registeredFrom) {
          const from = new Date(registeredFrom);
          from.setHours(0, 0, 0, 0);
          if (created < from) return false;
        }
        if (registeredTo) {
          const to = new Date(registeredTo);
          to.setHours(23, 59, 59, 999);
          if (created > to) return false;
        }
      }

      return true;
    });
  }, [
    enrichedUsers,
    activeTab,
    search,
    statusFilter,
    departmentFilter,
    roleFilter,
    responsibilityFilter,
    datePreset,
    registeredFrom,
    registeredTo,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeTab,
    search,
    statusFilter,
    departmentFilter,
    roleFilter,
    responsibilityFilter,
    datePreset,
    registeredFrom,
    registeredTo,
  ]);

  const totalPages = Math.ceil(filteredUsers.length / itemsPerPage);
  const currentItems = filteredUsers.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const openAddModal = (preferredType?: 'customer' | 'employee') => {
    const mode = preferredType || (activeTab === 'employee' ? 'employee' : 'customer');
    const defaultRole =
      mode === 'employee'
        ? staffRoles.find((r) => !isSuperAdminRole(r.name)) || staffRoles[0] || roles[0]
        : customerRoles[0] || roles[0];

    setEditUser(null);
    setShowPassword(false);
    setFormData({
      name: '',
      email: '',
      phone: '',
      password: '',
      roleId: defaultRole ? String(defaultRole.id) : '',
      status: 'Active',
    });
    setShowModal(true);
  };

  const openEditModal = (userObj: AccountUser) => {
    setEditUser(userObj);
    setShowPassword(false);
    setFormData({
      name: userObj.name || '',
      email: userObj.email || '',
      phone: userObj.phone || '',
      password: '',
      roleId: userObj.roleId?.toString() || '',
      status:
        String(userObj.status || 'active').toLowerCase() === 'active'
          ? 'Active'
          : 'Inactive',
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editUser) {
        const res = await api.put(`/admin/users/${editUser.id}`, formData);
        if (res.data?.success) {
          toast.success('Account updated successfully');
          setShowModal(false);
          fetchUsersOnly();
        }
      } else {
        const res = await api.post('/admin/users', formData);
        if (res.data?.success) {
          toast.success('Account created successfully');
          setShowModal(false);
          fetchUsersOnly();
        }
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Error saving account');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleStatus = async (u: any) => {
    const currentlyActive = String(u.status || 'active').toLowerCase() === 'active';
    const nextStatus = currentlyActive ? 'inactive' : 'active';
    try {
      const res = await api.put(`/admin/users/${u.id}`, { status: nextStatus });
      if (res.data?.success) {
        toast.success(`Account marked ${nextStatus}`);
        fetchUsersOnly();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update account status');
    }
  };

  const handleDelete = async (id: number) => {
    const result = await Swal.fire({
      title: 'Delete Account?',
      text: 'This user account will be deactivated and removed from active listings.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Yes, delete it!',
    });
    if (!result.isConfirmed) return;

    try {
      const res = await api.delete(`/admin/users/${id}`);
      if (res.data?.success) {
        toast.success('Account deleted successfully');
        fetchUsersOnly();
      }
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Error deleting account');
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setDepartmentFilter('all');
    setRoleFilter('all');
    setResponsibilityFilter('all');
    setDatePreset('all');
    setRegisteredFrom('');
    setRegisteredTo('');
  };

  const getRoleBadgeStyle = (roleName: string, userType: 'employee' | 'customer') => {
    if (userType === 'customer') return 'bg-slate-100 text-slate-700 border border-slate-200';
    const norm = normalizeRoleName(roleName);
    if (norm === 'Super Administrator') return 'bg-purple-50 text-purple-700 border border-purple-200';
    if (norm === 'Main Administrator') return 'bg-rose-50 text-rose-700 border border-rose-200';
    if (norm === 'Prescription Review Team') return 'bg-teal-50 text-teal-700 border border-teal-200';
    if (norm === 'Stockist') return 'bg-orange-50 text-orange-700 border border-orange-200';
    if (norm === 'Packaging Team') return 'bg-amber-50 text-amber-700 border border-amber-200';
    if (norm === 'Dispatch Team') return 'bg-blue-50 text-blue-700 border border-blue-200';
    return 'bg-indigo-50 text-indigo-700 border border-indigo-200';
  };

  const selectedModalRole = useMemo(() => {
    return roles.find((r) => String(r.id) === String(formData.roleId));
  }, [roles, formData.roleId]);

  if (loading) {
    return (
      <div className="flex-1 p-8 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="flex-1 p-4 md:p-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:justify-between lg:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-2.5">
            <Users className="w-7 h-7 text-brand-600" />
            User &amp; Employee Management
          </h1>
          <p className="text-slate-500 mt-1 text-sm sm:text-base">
            Manage registered customer accounts separately from internal company employees, departments, roles, and assigned responsibilities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ExportButtons
            disabled={filteredUsers.length === 0}
            onExport={(fmt: ExportFormat) => {
              const rows = filteredUsers.map((u) => ({
                'Account ID': `#${u.id}`,
                'Account Type': u.userType === 'employee' ? 'Company Employee' : 'Registered Customer',
                'Name': u.name || 'N/A',
                'Email': u.email || '',
                'Phone': u.phone || '',
                'Department': u.department,
                'Role': u.rawRoleName,
                'Assigned Responsibilities':
                  u.userType === 'employee'
                    ? u.responsibilities.map((r) => r.label).join('; ')
                    : 'Customer Shopping & Order Tracking',
                'Status': u.status || 'active',
                'Registered Date': u.createdAt ? new Date(u.createdAt).toLocaleString('en-IN') : '',
              }));
              const prefix =
                activeTab === 'employee'
                  ? 'dosebox_employees'
                  : activeTab === 'customer'
                    ? 'dosebox_customers'
                    : 'dosebox_all_accounts';
              exportRows(rows, prefix, fmt, 'Accounts');
            }}
          />
          <button
            type="button"
            onClick={() => openAddModal('customer')}
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center gap-2 text-xs sm:text-sm"
          >
            <Plus className="w-4 h-4 text-brand-600" /> Add Customer
          </button>
          <button
            type="button"
            onClick={() => openAddModal('employee')}
            className="bg-brand-600 hover:bg-brand-700 text-white font-bold py-2.5 px-4 rounded-xl transition-all shadow-sm flex items-center gap-2 text-xs sm:text-sm"
          >
            <Briefcase className="w-4 h-4" /> Add Employee
          </button>
        </div>
      </div>

      {/* Overview Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Total Accounts</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{counts.total}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Registered Customers</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">{counts.customers}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Company Employees</p>
          <p className="text-2xl font-black text-indigo-600 mt-1">{counts.employees}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-xs font-bold uppercase text-slate-400">Active / Filtered</p>
          <p className="text-2xl font-black text-brand-600 mt-1">
            {counts.active} <span className="text-sm font-semibold text-slate-400">/ {filteredUsers.length} shown</span>
          </p>
        </div>
      </div>

      {/* Organized View Switch Tabs: All / Customers / Company Employees */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 pt-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
          <div className="flex items-center gap-2 flex-wrap pb-3">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 ${
                activeTab === 'all'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>All Accounts ({counts.total})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('customer');
                setDepartmentFilter('all');
                setRoleFilter('all');
                setResponsibilityFilter('all');
              }}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 ${
                activeTab === 'customer'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>Registered Customers ({counts.customers})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('employee')}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 ${
                activeTab === 'employee'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Briefcase className="w-4 h-4" />
              <span>Company Employees ({counts.employees})</span>
            </button>
          </div>
        </div>

        {/* Multi-criteria Filter Bar */}
        <div className="p-5 border-b border-slate-100 space-y-3 bg-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-brand-600" /> Filter {activeTab === 'employee' ? 'Company Employees' : activeTab === 'customer' ? 'Customers' : 'Accounts'}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-bold text-slate-500 hover:text-brand-600"
            >
              Reset All Filters
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Name / Contact Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name, email, phone, ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 focus:bg-white text-sm font-medium"
              />
            </div>

            {/* Account Status */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 text-sm font-medium"
            >
              <option value="all">All Account Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive / Suspended</option>
            </select>

            {/* Registration Date Preset */}
            <div className="relative flex items-center">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <select
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value as any)}
                className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 text-sm font-medium"
              >
                <option value="all">All Registration Dates</option>
                <option value="today">Registered Today</option>
                <option value="7d">Last 7 Days</option>
                <option value="month">This Month</option>
                <option value="custom">Custom Date Range</option>
              </select>
            </div>

            {/* Department Filter (Employees & All) */}
            {activeTab !== 'customer' && (
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 text-sm font-medium"
              >
                <option value="all">All Departments</option>
                {EMPLOYEE_DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    Dept: {dept}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Employee Role & Responsibility Filters + Custom Dates */}
          <div className="flex flex-wrap items-center gap-3">
            {activeTab !== 'customer' && (
              <>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="px-3 py-2 bg-indigo-50/50 border border-indigo-200/80 rounded-xl focus:outline-none focus:border-indigo-500 text-xs sm:text-sm font-semibold text-indigo-950"
                >
                  <option value="all">All Employee Roles</option>
                  {staffRoles.map((r) => (
                    <option key={r.id} value={String(r.id)}>
                      Role: {r.name}
                    </option>
                  ))}
                </select>

                <select
                  value={responsibilityFilter}
                  onChange={(e) => setResponsibilityFilter(e.target.value)}
                  className="px-3 py-2 bg-indigo-50/50 border border-indigo-200/80 rounded-xl focus:outline-none focus:border-indigo-500 text-xs sm:text-sm font-semibold text-indigo-950 max-w-xs"
                >
                  <option value="all">All Assigned Responsibilities</option>
                  {PERMISSION_DEFINITIONS.map((perm) => (
                    <option key={perm.key} value={perm.key}>
                      {perm.label}
                    </option>
                  ))}
                </select>
              </>
            )}

            {datePreset === 'custom' && (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-500">Registered:</span>
                <input
                  type="date"
                  value={registeredFrom}
                  onChange={(e) => setRegisteredFrom(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
                />
                <span className="text-slate-400 text-xs">to</span>
                <input
                  type="date"
                  value={registeredTo}
                  onChange={(e) => setRegisteredTo(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
                />
              </div>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[980px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="py-4 px-5 text-xs font-bold text-slate-500 uppercase tracking-wider">ID</th>
                <th className="py-4 px-5 text-xs font-bold text-slate-500 uppercase tracking-wider">Name &amp; User Type</th>
                <th className="py-4 px-5 text-xs font-bold text-slate-500 uppercase tracking-wider">Contact Info</th>
                <th className="py-4 px-5 text-xs font-bold text-slate-500 uppercase tracking-wider">Department &amp; Role</th>
                <th className="py-4 px-5 text-xs font-bold text-slate-500 uppercase tracking-wider">Assigned Responsibilities</th>
                <th className="py-4 px-5 text-xs font-bold text-slate-500 uppercase tracking-wider">Status</th>
                <th className="py-4 px-5 text-xs font-bold text-slate-500 uppercase tracking-wider">Registered</th>
                <th className="py-4 px-5 text-xs font-bold text-slate-500 uppercase tracking-wider text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currentItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500 font-medium">
                    No accounts match your current filters.
                  </td>
                </tr>
              ) : (
                currentItems.map((u) => {
                  const isActive = String(u.status || 'active').toLowerCase() === 'active';
                  const targetIsSuperAdmin = isSuperAdminRole(u.rawRoleName);
                  const canManageTarget = isSuperAdmin || !targetIsSuperAdmin;

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-4 px-5 text-sm text-slate-500 font-semibold">#{u.id}</td>
                      <td className="py-4 px-5">
                        <div className="font-bold text-slate-900">{u.name || 'N/A'}</div>
                        <span
                          className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                            u.userType === 'employee'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}
                        >
                          {u.userType === 'employee' ? (
                            <>
                              <Briefcase className="w-3 h-3" /> Company Employee
                            </>
                          ) : (
                            <>
                              <UserCheck className="w-3 h-3" /> Customer
                            </>
                          )}
                        </span>
                      </td>
                      <td className="py-4 px-5">
                        <div className="text-sm text-slate-700 font-medium">{u.email}</div>
                        <div className="text-xs text-slate-500 mt-0.5">{u.phone || 'No phone provided'}</div>
                      </td>
                      <td className="py-4 px-5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${getRoleBadgeStyle(
                            u.rawRoleName,
                            u.userType
                          )}`}
                        >
                          {u.rawRoleName}
                        </span>
                        {u.userType === 'employee' && (
                          <div className="text-[11px] font-semibold text-slate-500 mt-1">
                            Dept: {u.department}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-5 max-w-[260px]">
                        {u.userType === 'employee' ? (
                          u.responsibilities.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {u.responsibilities.slice(0, 2).map((resp) => (
                                <span
                                  key={resp.key}
                                  className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold"
                                >
                                  {resp.label}
                                </span>
                              ))}
                              {u.responsibilities.length > 2 && (
                                <span
                                  title={u.responsibilities.map((r) => r.label).join(', ')}
                                  className="px-2 py-0.5 rounded bg-brand-50 text-brand-700 border border-brand-200 text-[10px] font-bold cursor-help"
                                >
                                  +{u.responsibilities.length - 2} more
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">No workflow permissions</span>
                          )
                        ) : (
                          <span className="text-xs text-slate-400">Customer Portal</span>
                        )}
                      </td>
                      <td className="py-4 px-5">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold capitalize ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {u.status || 'active'}
                        </span>
                      </td>
                      <td className="py-4 px-5 text-xs text-slate-500 font-medium">
                        {new Date(u.createdAt).toLocaleString('en-IN', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-4 px-5 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={!canManageTarget}
                            onClick={() => handleQuickToggleStatus(u)}
                            className={`p-2 rounded-lg transition-colors disabled:opacity-30 ${
                              isActive
                                ? 'text-amber-600 hover:bg-amber-50'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            }`}
                            title={isActive ? 'Suspend Account' : 'Activate Account'}
                          >
                            <Power className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!canManageTarget}
                            onClick={() => openEditModal(u)}
                            className="p-2 text-slate-500 hover:text-brand-600 hover:bg-brand-50 rounded-lg transition-colors disabled:opacity-30"
                            title="Edit Account & Role"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!canManageTarget}
                            onClick={() => handleDelete(u.id)}
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-30"
                            title="Delete Account"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={filteredUsers.length}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
        />
      </div>

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50">
              <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                {editUser ? (
                  <Edit className="w-5 h-5 text-brand-600" />
                ) : (
                  <Plus className="w-5 h-5 text-brand-600" />
                )}
                {editUser ? 'Edit Account' : 'Create User / Employee Account'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500"
                    placeholder="e.g. Rahul Sharma"
                  />
                </div>

                <div className="col-span-2 md:col-span-1">
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500"
                    placeholder="name@dosebox.in"
                  />
                </div>

                <div className="col-span-2 md:col-span-1">
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500"
                    placeholder="+91..."
                  />
                </div>

                <div className="col-span-2 md:col-span-1">
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Account Type &amp; Role
                  </label>
                  <select
                    value={formData.roleId}
                    onChange={(e) => setFormData({ ...formData, roleId: e.target.value })}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500"
                  >
                    <optgroup label="Company Employees (Department Teams)">
                      {staffRoles
                        .filter((r) => isSuperAdmin || !isSuperAdminRole(r.name))
                        .map((role) => (
                          <option key={role.id} value={role.id}>
                            {role.name}
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="Registered Customers">
                      {customerRoles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div className="col-span-2 md:col-span-1">
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                {selectedModalRole && (
                  <div className="col-span-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-slate-800">
                      <ShieldCheck className="w-4 h-4 text-brand-600" />
                      <span>
                        {isStaffRole(selectedModalRole.name)
                          ? `Company Employee • Dept: ${getDepartmentForRole(selectedModalRole.name)}`
                          : 'Registered Customer Account'}
                      </span>
                    </div>
                    {selectedModalRole.description && (
                      <p className="text-slate-500">{selectedModalRole.description}</p>
                    )}
                  </div>
                )}

                <div className="col-span-2">
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    {editUser ? 'Reset Password (optional)' : 'Password *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required={!editUser}
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                      className="w-full px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500 pr-10"
                      placeholder={editUser ? 'Leave blank to keep current' : 'Create a password'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-4 flex justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 py-2.5 text-slate-600 font-bold hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 text-white font-bold rounded-xl transition-all shadow-sm disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editUser ? 'Update Account' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
