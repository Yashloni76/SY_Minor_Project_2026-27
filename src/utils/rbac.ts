import type { UserRole } from '../types/roadsense';

export interface RolePermissions {
  canEditDefects: boolean;
  canReviewQueue: boolean;
  canImportData: boolean;
  canExportData: boolean;
  canControlDevices: boolean;
  canManageSettings: boolean;
  canManageUsers: boolean;
  canScheduleReports: boolean;
}

export function getPermissions(role: UserRole | undefined): RolePermissions {
  if (role === 'Admin') {
    return {
      canEditDefects: true,
      canReviewQueue: true,
      canImportData: true,
      canExportData: true,
      canControlDevices: true,
      canManageSettings: true,
      canManageUsers: true,
      canScheduleReports: true,
    };
  }
  if (role === 'Engineer') {
    return {
      canEditDefects: true,
      canReviewQueue: true,
      canImportData: true,
      canExportData: true,
      canControlDevices: true,
      canManageSettings: false,
      canManageUsers: false,
      canScheduleReports: true,
    };
  }
  return {
    canEditDefects: false,
    canReviewQueue: false,
    canImportData: false,
    canExportData: true,
    canControlDevices: false,
    canManageSettings: false,
    canManageUsers: false,
    canScheduleReports: false,
  };
}

export function roleRestrictionTooltip(requiredRole: 'Engineer' | 'Admin'): string;
export function roleRestrictionTooltip(action: string, requiredRole: 'Engineer' | 'Admin'): string;
export function roleRestrictionTooltip(
  first: string,
  second?: 'Engineer' | 'Admin'
): string {
  const requiredRole = second ?? (first as 'Engineer' | 'Admin');
  const action = second ? ` to ${first}` : '';
  return requiredRole === 'Admin'
    ? `Admin role required${action}`
    : `Engineer or Admin role required${action} — Viewers have read-only access`;
}
