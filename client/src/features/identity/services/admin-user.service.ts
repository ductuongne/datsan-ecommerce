import { apiFetch } from '@/lib/api'
import type { ApiSuccessResponse } from '@/types/api'
import type {
  AdminUserItem,
  ListAuditLogsQuery,
  ListUsersQuery,
  SecurityAuditLogItem,
  UserProfile,
  UserRole,
  UserStatus,
} from '@/types/auth'

export async function listAdminUsers(
  query: ListUsersQuery = {},
): Promise<ApiSuccessResponse<AdminUserItem[]>> {
  const qs = new URLSearchParams()
  if (query.page) qs.set('page', String(query.page))
  if (query.limit) qs.set('limit', String(query.limit))
  if (query.role) qs.set('role', query.role)
  if (query.status) qs.set('status', query.status)
  if (query.q) qs.set('q', query.q)
  const str = qs.toString()
  return apiFetch<AdminUserItem[]>(`/identity/users${str ? `?${str}` : ''}`)
}

export async function updateAdminUserRole(
  id: number,
  role: UserRole,
): Promise<UserProfile> {
  const res = await apiFetch<UserProfile>(`/identity/users/${id}/role`, {
    method: 'PATCH',
    body: { role },
  })
  return res.data
}

export async function updateAdminUserStatus(
  id: number,
  status: UserStatus,
  reason?: string,
): Promise<UserProfile> {
  const res = await apiFetch<UserProfile>(`/identity/users/${id}/status`, {
    method: 'PATCH',
    body: { status, ...(reason ? { reason } : {}) },
  })
  return res.data
}

export async function unlockAdminUser(id: number): Promise<void> {
  await apiFetch(`/identity/users/${id}/unlock`, { method: 'POST' })
}

export async function listSecurityAuditLogs(
  query: ListAuditLogsQuery = {},
): Promise<ApiSuccessResponse<SecurityAuditLogItem[]>> {
  const qs = new URLSearchParams()
  if (query.page) qs.set('page', String(query.page))
  if (query.limit) qs.set('limit', String(query.limit))
  if (query.userId) qs.set('userId', String(query.userId))
  if (query.actionType) qs.set('actionType', query.actionType)
  if (query.severity) qs.set('severity', query.severity)
  if (query.from) qs.set('from', query.from)
  if (query.to) qs.set('to', query.to)
  const str = qs.toString()
  return apiFetch<SecurityAuditLogItem[]>(`/identity/audit-logs${str ? `?${str}` : ''}`)
}
