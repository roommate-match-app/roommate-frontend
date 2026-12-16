// HTTP-клиент и все вызовы API бэкенда «КакДостатьСоседа».
// Базовый URL берётся из VITE_API_URL; по умолчанию запросы идут на тот же хост
// (dev-сервер Vite проксирует /api и /media на бэкенд, см. vite.config.ts).

import type {
  Announcement,
  AnnouncementAmenities,
  AnnouncementRules,
  Application,
  AuthUser,
  Candidate,
  Chat,
  Complaint,
  Favorite,
  LikeOut,
  LikeResult,
  Match,
  Message,
  NotificationItem,
  Preferences,
  Profile,
  RatingSummary,
  RentalType,
  Review,
  TokenPair,
  UUID,
} from './types'

export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? ''

const TOKEN_KEY = 'roommate-auth'

export interface StoredAuth {
  access: string
  refresh: string | null
}

export function loadAuth(): StoredAuth | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY)
    return raw ? (JSON.parse(raw) as StoredAuth) : null
  } catch {
    return null
  }
}

export function saveAuth(auth: StoredAuth | null): void {
  if (auth) localStorage.setItem(TOKEN_KEY, JSON.stringify(auth))
  else localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

let refreshPromise: Promise<boolean> | null = null

async function tryRefresh(): Promise<boolean> {
  const auth = loadAuth()
  if (!auth?.refresh) return false
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh_token: auth.refresh }),
        })
        if (!res.ok) {
          saveAuth(null)
          return false
        }
        const data = (await res.json()) as TokenPair
        saveAuth({ access: data.access_token, refresh: data.refresh_token ?? auth.refresh })
        return true
      } catch {
        return false
      } finally {
        refreshPromise = null
      }
    })()
  }
  return refreshPromise
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const auth = loadAuth()
  const headers = new Headers(options.headers)
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (auth?.access) headers.set('Authorization', `Bearer ${auth.access}`)

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers })

  if (res.status === 401 && retry && auth?.refresh) {
    if (await tryRefresh()) return apiFetch<T>(path, options, false)
  }
  if (!res.ok) {
    let detail = STATUS_MESSAGES[res.status] ?? `Ошибка запроса (${res.status})`
    try {
      const data = (await res.json()) as { detail?: unknown }
      const parsed = localizedDetail(data?.detail)
      if (parsed) detail = parsed
    } catch {
      /* тело не JSON — оставляем русское сообщение по статусу */
    }
    throw new ApiError(res.status, detail)
  }
  if (res.status === 204) return undefined as T
  const contentType = res.headers.get('Content-Type') ?? ''
  if (!contentType.includes('application/json')) return undefined as T
  return (await res.json()) as T
}

const STATUS_MESSAGES: Record<number, string> = {
  400: 'Некорректный запрос',
  401: 'Требуется авторизация',
  403: 'Доступ запрещён',
  404: 'Запись не найдена',
  409: 'Такая запись уже существует',
  413: 'Файл слишком большой',
  422: 'Проверьте правильность заполнения полей',
  429: 'Слишком много запросов, повторите позже',
  500: 'Внутренняя ошибка сервера',
  502: 'Сервер временно недоступен',
  503: 'Сервис временно недоступен',
}

function localizedDetail(detail: unknown): string | null {
  if (typeof detail === 'string' && detail.trim()) return detail
  if (Array.isArray(detail)) {
    const messages = detail
      .map(item => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object' && typeof (item as { msg?: unknown }).msg === 'string') {
          return (item as { msg: string }).msg
        }
        return ''
      })
      .filter(Boolean)
    if (messages.length > 0) return messages.join('; ')
  }
  return null
}

const jsonBody = (payload: unknown): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(payload),
})

function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value))
  }
  const result = search.toString()
  return result ? `?${result}` : ''
}

export interface CandidateFilters {
  city?: string
  district?: string
  metro_station?: string
  gender?: 'male' | 'female'
  age_min?: number
  age_max?: number
  min_compatibility?: number
  limit?: number
  offset?: number
}

export interface AnnouncementPayload {
  title?: string | null
  rental_type?: RentalType
  hidden?: boolean
  room_price?: number
  total_rooms?: number
  area?: number
  move_in_date?: string
  description?: string | null
  address?: {
    city: string
    street: string
    house_number: string
    district: string
    metro_station: string
    minutes_to_metro?: number
  }
  rules?: AnnouncementRules
  amenities?: AnnouncementAmenities
  photos?: { url: string; is_main?: boolean; position?: number }[]
}

export const api = {
  auth: {
    register: (email: string, password: string) =>
      apiFetch<TokenPair>('/api/auth/register', jsonBody({ email, password })),
    login: (email: string, password: string) =>
      apiFetch<TokenPair>('/api/auth/login', jsonBody({ email, password })),
    me: () => apiFetch<AuthUser>('/api/auth/me'),
  },

  profiles: {
    me: () => apiFetch<Profile>('/api/profiles/me'),
    create: (payload: Record<string, unknown>) =>
      apiFetch<Profile>('/api/profiles/me', jsonBody(payload)),
    update: (payload: Record<string, unknown>) =>
      apiFetch<Profile>('/api/profiles/me', { method: 'PUT', body: JSON.stringify(payload) }),
    myPreferences: () => apiFetch<Preferences>('/api/profiles/me/preferences'),
    savePreferences: (payload: Preferences) =>
      apiFetch<Preferences>('/api/profiles/me/preferences', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    byUser: (userId: UUID) => apiFetch<Profile>(`/api/profiles/${userId}`),
    registerView: (userId: UUID) =>
      apiFetch<void>(`/api/profiles/${userId}/view`, { method: 'POST' }),
  },

  candidates: {
    list: (filters: CandidateFilters = {}) =>
      apiFetch<Candidate[]>(
        `/api/candidates${queryString({
          city: filters.city,
          district: filters.district,
          metro_station: filters.metro_station,
          gender: filters.gender,
          age_min: filters.age_min,
          age_max: filters.age_max,
          min_compatibility: filters.min_compatibility,
          limit: filters.limit,
          offset: filters.offset,
        })}`,
      ),
  },

  likes: {
    like: (userId: UUID) => apiFetch<LikeResult>(`/api/likes/${userId}`, { method: 'POST' }),
    unlike: (userId: UUID) => apiFetch<void>(`/api/likes/${userId}`, { method: 'DELETE' }),
    received: () => apiFetch<LikeOut[]>('/api/likes/received'),
    sent: () => apiFetch<LikeOut[]>('/api/likes/sent'),
  },

  matches: {
    list: () => apiFetch<Match[]>('/api/matches'),
  },

  chats: {
    list: () => apiFetch<Chat[]>('/api/chats'),
    unreadCount: () => apiFetch<{ count: number }>('/api/chats/unread-count'),
    messages: (chatId: UUID) => apiFetch<Message[]>(`/api/chats/${chatId}/messages`),
    send: (chatId: UUID, content: string) =>
      apiFetch<Message>(`/api/chats/${chatId}/messages`, jsonBody({ content })),
    markRead: (chatId: UUID) =>
      apiFetch<void>(`/api/chats/${chatId}/read`, { method: 'POST' }),
  },

  notifications: {
    list: (unreadOnly = false) =>
      apiFetch<NotificationItem[]>(`/api/notifications${unreadOnly ? '?unread_only=true' : ''}`),
    unreadCount: () => apiFetch<{ count: number }>('/api/notifications/unread-count'),
    readAll: () => apiFetch<void>('/api/notifications/read-all', { method: 'POST' }),
    read: (id: UUID) =>
      apiFetch<NotificationItem>(`/api/notifications/${id}/read`, { method: 'POST' }),
  },

  reviews: {
    create: (reviewedUserId: UUID, rating: number, comment: string) =>
      apiFetch<Review>(
        '/api/reviews',
        jsonBody({ reviewed_user_id: reviewedUserId, rating, comment: comment || null }),
      ),
    byUser: (userId: UUID) => apiFetch<Review[]>(`/api/users/${userId}/reviews`),
    rating: (userId: UUID) => apiFetch<RatingSummary>(`/api/users/${userId}/rating`),
  },

  announcements: {
    list: (filters: {
      city?: string
      district?: string
      metro_station?: string
      max_price?: number
      rental_type?: RentalType
    } = {}) =>
      apiFetch<Announcement[]>(
        `/api/announcements${queryString({
          city: filters.city,
          district: filters.district,
          metro_station: filters.metro_station,
          max_price: filters.max_price,
          rental_type: filters.rental_type,
        })}`,
      ),
    mine: () => apiFetch<Announcement[]>('/api/announcements/mine'),
    get: (announcementId: UUID) =>
      apiFetch<Announcement>(`/api/announcements/${announcementId}`),
    create: (payload: AnnouncementPayload) =>
      apiFetch<Announcement>('/api/announcements', jsonBody(payload)),
    update: (announcementId: UUID, payload: AnnouncementPayload) =>
      apiFetch<Announcement>(`/api/announcements/${announcementId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    remove: (announcementId: UUID) =>
      apiFetch<void>(`/api/announcements/${announcementId}`, { method: 'DELETE' }),
    apply: (announcementId: UUID, message: string) =>
      apiFetch<Application>(
        `/api/announcements/${announcementId}/applications`,
        jsonBody({ message: message || null }),
      ),
  },

  applications: {
    mine: () => apiFetch<Application[]>('/api/applications/me'),
    decide: (applicationId: UUID, status: 'accepted' | 'rejected') =>
      apiFetch<Application>(`/api/applications/${applicationId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
  },

  favorites: {
    list: () => apiFetch<Favorite[]>('/api/favorites'),
    add: (targetType: Favorite['target_type'], targetId: UUID) =>
      apiFetch<Favorite>(
        '/api/favorites',
        jsonBody({ target_type: targetType, target_id: targetId }),
      ),
    remove: (favoriteId: UUID) =>
      apiFetch<void>(`/api/favorites/${favoriteId}`, { method: 'DELETE' }),
  },

  admin: {
    users: (search = '') =>
      apiFetch<AuthUser[]>(
        `/api/admin/users${queryString({ search: search || undefined, limit: 200 })}`,
      ),
    blockUser: (userId: UUID) =>
      apiFetch<AuthUser>(`/api/admin/users/${userId}/block`, { method: 'POST' }),
    unblockUser: (userId: UUID) =>
      apiFetch<AuthUser>(`/api/admin/users/${userId}/unblock`, { method: 'POST' }),
    complaints: (status?: string) =>
      apiFetch<Complaint[]>(
        `/api/admin/complaints${queryString({ status, limit: 200 })}`,
      ),
    updateComplaint: (complaintId: UUID, status: Complaint['status']) =>
      apiFetch<Complaint>(`/api/admin/complaints/${complaintId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    announcements: () =>
      apiFetch<Announcement[]>('/api/admin/announcements?limit=200'),
    deleteAnnouncement: (announcementId: UUID) =>
      apiFetch<void>(`/api/admin/announcements/${announcementId}`, {
        method: 'DELETE',
      }),
  },

  uploads: {
    image: async (file: File): Promise<{ url: string }> => {
      const form = new FormData()
      form.append('file', file)
      return apiFetch<{ url: string }>('/api/uploads', { method: 'POST', body: form })
    },
  },

  health: () => apiFetch<{ status: string }>('/health'),
}

export function mediaUrl(path: string | null | undefined): string {
  if (!path) return ''
  if (/^https?:\/\//.test(path)) return path
  return `${API_BASE}${path}`
}

