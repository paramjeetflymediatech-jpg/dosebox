'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../lib/api';
import {
  CanonicalRoleName,
  PermissionKey,
  hasPermission as checkPerm,
  isStaffRole,
  isSuperAdminRole,
  normalizeRoleName,
  resolveRolePermissions,
} from '../lib/rbac';

interface UserProfile {
  id: number;
  name: string;
  email: string;
  phone?: string;
  role: string;
  canonicalRole?: CanonicalRoleName;
  permissions?: PermissionKey[];
  doseboxTokens?: number;
  dlNo?: string;
  gstin?: string;
}

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<boolean>;
  departmentLogin: (email: string, password: string, department?: string) => Promise<{ success: boolean; message?: string; user?: UserProfile }>;
  googleLogin: (googleId: string, email: string, name: string, avatar: string) => Promise<boolean>;
  logout: () => void;
  refreshPermissions: () => Promise<void>;
  hasPermission: (permission: PermissionKey) => boolean;
  isSuperAdmin: boolean;
  isMainAdmin: boolean;
  isAdmin: boolean;
  isLeadership: boolean;
  isMedico: boolean;
  isCustomer: boolean;
  isPharmacist: boolean;
  isStockist: boolean;
  isPackagingTeam: boolean;
  isDispatchTeam: boolean;
  isStaff: boolean;
  canonicalRole: CanonicalRoleName;
  effectivePermissions: PermissionKey[];
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshPermissions = async () => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('accessToken') : null;
      if (!token) return;
      const res = await api.get('/auth/session');
      if (res.data?.success && res.data?.user) {
        const updatedUser = res.data.user;
        localStorage.setItem('user', JSON.stringify(updatedUser));
        setUser(updatedUser);
      }
    } catch {
      // Ignore silent refresh error
    }
  };

  // Read session on startup & keep role permissions synced with server
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedUser = localStorage.getItem('user');
      const token = localStorage.getItem('accessToken');
      if (storedUser && token) {
        try {
          setUser(JSON.parse(storedUser));
          refreshPermissions();
        } catch {
          localStorage.clear();
        }
      }
      setLoading(false);

      const handleLogoutEvent = () => {
        setUser(null);
        localStorage.removeItem('accessToken');
        localStorage.removeItem('refreshToken');
        localStorage.removeItem('user');
        window.dispatchEvent(new CustomEvent('auth_login_required'));
      };
      window.addEventListener('auth_logout', handleLogoutEvent);
      return () => window.removeEventListener('auth_logout', handleLogoutEvent);
    }
  }, []);

  const departmentLogin = async (
    email: string,
    password: string,
    department?: string
  ): Promise<{ success: boolean; message?: string; user?: UserProfile }> => {
    try {
      const res = await api.post('/auth/login', { email, password, department });
      if (res.data?.success) {
        const { accessToken, refreshToken, user: userData } = res.data;
        localStorage.setItem('accessToken', accessToken);
        localStorage.setItem('refreshToken', refreshToken);
        localStorage.setItem('user', JSON.stringify(userData));
        setUser(userData);
        return { success: true, user: userData };
      }
      return { success: false, message: res.data?.message || 'Invalid credentials' };
    } catch (err: any) {
      console.error('Login error:', err);
      return {
        success: false,
        message: err?.response?.data?.message || 'Invalid credentials',
      };
    }
  };

  const login = async (email: string, password: string): Promise<boolean> => {
    const res = await departmentLogin(email, password);
    return res.success;
  };

  const googleLogin = async (googleId: string, email: string, name: string, avatar: string): Promise<boolean> => {
    try {
      const res = await api.post('/auth/google', { googleId, email, name, avatar });
      if (res.data?.success) {
        const { accessToken, refreshToken, user: userData } = res.data;
        localStorage.setItem('accessToken', accessToken);
        localStorage.setItem('refreshToken', refreshToken);
        localStorage.setItem('user', JSON.stringify(userData));
        setUser(userData);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Google login error:', err);
      return false;
    }
  };

  const logout = () => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    setUser(null);
    if (typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  const canonicalRole: CanonicalRoleName = user ? normalizeRoleName(user.role) : 'Customer';
  const effectivePermissions: PermissionKey[] = user
    ? user.permissions && user.permissions.length > 0
      ? user.permissions
      : resolveRolePermissions(user.role)
    : [];

  const isSuperAdmin = Boolean(user && isSuperAdminRole(user.role));
  const isMainAdmin = canonicalRole === 'Main Administrator';
  const isAdmin = isSuperAdmin || isMainAdmin;
  const isLeadership = user?.role === 'Leadership';
  const isMedico = canonicalRole === 'Prescription Review Team';
  const isPharmacist = canonicalRole === 'Prescription Review Team';
  const isStockist = canonicalRole === 'Stockist';
  const isPackagingTeam = canonicalRole === 'Packaging Team';
  const isDispatchTeam = canonicalRole === 'Dispatch Team';
  const isStaff = Boolean(user && isStaffRole(user.role));
  const isCustomer = !user || !isStaff;

  const hasPermission = (permission: PermissionKey): boolean => {
    if (!user) return false;
    return checkPerm(user.role, effectivePermissions, permission);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        departmentLogin,
        googleLogin,
        logout,
        refreshPermissions,
        hasPermission,
        isSuperAdmin,
        isMainAdmin,
        isAdmin,
        isLeadership,
        isMedico,
        isCustomer,
        isPharmacist,
        isStockist,
        isPackagingTeam,
        isDispatchTeam,
        isStaff,
        canonicalRole,
        effectivePermissions,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
