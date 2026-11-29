export type Id = string | number

export type Account = {
  id: Id
  email: string | null
  name: string
  avatarUrl?: string
  platformAdmin: boolean
}

export type UserRow = Pick<Account, 'id' | 'email' | 'name' | 'platformAdmin'> & {
  qqNumber: string | null
  avatarUrl: string | null
  banned: boolean
  createdAt: string
}

export type UserDetails = UserRow & {
  activeSessions: number
  bootstrapAdmin: boolean
}

export type LoginRecord = { id: Id; loggedInAt: string; sourceIp: string }

export type ServerRow = {
  id: Id
  name: string
  ownerId: Id
  ownerName: string
  disabled: boolean
  createdAt: string
  memberCount: number
  channelCount: number
}

export type ServerDetails = ServerRow & { realtimePool: string }

export type ServerMember = {
  id: Id
  name: string
  role: 'OWNER' | 'ADMIN' | 'MEMBER'
  banned: boolean
}

export type ServerChannel = {
  id: Id
  name: string
  categoryName: string | null
  privateChannel: boolean
  archived: boolean
}

export type ServerAudit = Pick<Audit, 'id' | 'action' | 'actorName' | 'reason' | 'createdAt'>

export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED'

export type Report = {
  id: Id
  messageId: Id
  channelName: string
  serverName: string
  reporterName: string
  authorName: string
  body: string
  reason: string
  status: ReportStatus
  createdAt: string
  resolution: string | null
}

export type Audit = {
  id: Id
  actorId?: Id
  actorEmail?: string
  actorName: string
  action: string
  targetType: string
  targetId: Id
  targetName?: string | null
  reason: string
  createdAt: string
}

export type ContextMessage = {
  id: Id
  authorName: string
  body: string
  createdAt: string
  deleted: boolean
}

export type Page<T> = { items: T[]; hasMore: boolean }

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

async function request(path: string, options: RequestInit) {
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')

  const response = await fetch('/api' + path, { ...options, headers })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new ApiError(response.status, body?.message || `请求失败（${response.status}）`)
  }

  return response
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await request(path, options)
  if (response.status === 204 || !response.headers.get('Content-Type')?.includes('application/json')) {
    return undefined as T
  }
  return response.json()
}

export async function exportFeedback() {
  const response = await request('/admin/feedback/export', {})
  if (!response.headers.get('Content-Type')?.startsWith('text/csv')) {
    throw new Error('服务器未返回 CSV 文件，请稍后重试。')
  }
  return response.blob()
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '连接失败，请稍后重试。'
}
