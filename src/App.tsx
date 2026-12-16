import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import './App.css'
import { MapView } from './components/MapView'
import { MetroDots } from './components/MetroDots'
import { SearchableSelect } from './components/SearchableSelect'
import { useAuth } from './context/useAuth'
import { ApiError, api, mediaUrl, type AnnouncementPayload } from './lib/api'
import {
  LISTING_PLACEHOLDER,
  PROFILE_PLACEHOLDER,
  candidateToPerson,
  matchToPerson,
  profilePhoto,
  toChatItem,
  toListing,
  toNotificationView,
  toPerson,
  type ChatItem,
  type Listing,
  type NotificationView,
  type Person,
} from './lib/adapters'
import { CITIES, getMetroStations } from './lib/locations'
import type { AuthUser, Complaint, Favorite, Message, Preferences, Profile } from './lib/types'

// Текст ошибки для показа пользователю.
function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof TypeError && /fetch|network|load failed/i.test(error.message)) {
    return 'Не удалось подключиться к серверу. Проверьте интернет-соединение и повторите попытку.'
  }
  if (error instanceof SyntaxError) return 'Сервер вернул некорректный ответ. Попробуйте ещё раз.'
  if (error instanceof Error && error.message) {
    // Не показываем пользователю технические английские тексты браузера/сервера.
    if (/[A-Za-z]/.test(error.message) && !/[А-Яа-яЁё]/.test(error.message)) {
      return 'Произошла ошибка. Попробуйте ещё раз.'
    }
    return error.message
  }
  return 'Произошла ошибка'
}

// Склонение существительного по числу (1 человек, 2 человека, 5 человек).
function pluralizeCount(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few
  return many
}

type Route = 'home' | 'auth' | 'browse' | 'person' | 'questionnaire' | 'messages' | 'listings' | 'listing' | 'publish' | 'profile' | 'my-listings' | 'favorites' | 'matches' | 'notifications' | 'review' | 'admin'

// Сообщение, которое автоматически отправляется владельцу объявления при отклике.
const DEFAULT_APPLICATION_MESSAGE = 'Здравствуйте! Хочу откликнуться на ваше объявление и обсудить подселение.'

// Демонстрационные данные для статических (маркетинговых) блоков лендинга.
const people: Person[] = [
  { id: 'demo-1', name: 'Аня', age: 22, budget: 35000, district: 'ЦАО', metro: 'м. Тульская', minutes: 7, date: '10 октября', image: 'photo-1534528741775-53994a69daeb', tags: ['Не курю', 'Есть кот', 'Жаворонок'], about: 'Учусь и параллельно работаю. Ищу квартиру ближе к центру или в районе Тульской.', match: 98, city: 'Москва' },
  { id: 'demo-2', name: 'Максим', age: 24, budget: 40000, district: 'ЮАО', metro: 'м. Нагатинская', minutes: 10, date: '1 ноября', image: 'photo-1500648767791-00dcc994a43e', tags: ['Не курю', 'Сова', 'Спорт'], about: 'Работаю разработчиком, в свободное время занимаюсь спортом и люблю настольные игры.', match: 94, city: 'Москва' },
  { id: 'demo-3', name: 'Даша', age: 21, budget: 30000, district: 'САО', metro: 'м. Войковская', minutes: 5, date: '15 октября', image: 'photo-1524504388940-b1c1722653e1', tags: ['Не курю', 'Без животных', 'Ранние подъёмы'], about: 'Учусь на архитектора, люблю прогулки, музеи и уютные вечера.', match: 91, city: 'Москва' },
  { id: 'demo-4', name: 'Кирилл', age: 26, budget: 40000, district: 'ЦАО', metro: 'м. Курская', minutes: 8, date: '20 октября', image: 'photo-1506794778202-cad84cf45f1d', tags: ['Не курю', 'Есть кот', 'Спокойный ритм'], about: 'Работаю в дизайне, ценю чистоту и личные границы.', match: 89, city: 'Москва' },
  { id: 'demo-5', name: 'Лена', age: 23, budget: 35000, district: 'ЗАО', metro: 'м. Проспект Вернадского', minutes: 10, date: '1 октября', image: 'photo-1517841905240-472988babdf9', tags: ['Не курю', 'Сова', 'Люблю готовить'], about: 'Музыка, кино и хороший кофе — мои маленькие радости.', match: 87, city: 'Москва' },
  { id: 'demo-6', name: 'Никита', age: 25, budget: 40000, district: 'СВАО', metro: 'м. Алексеевская', minutes: 6, date: '15 октября', image: 'photo-1507003211169-0a1dd7228f2d', tags: ['Не курю', 'Спорт', 'Без животных'], about: 'Работаю удалённо, люблю бег и путешествия.', match: 84, city: 'Москва' },
]
const listingPhotos = ['photo-1600210492486-724fe5c67fb0', 'photo-1600607687939-ce8a6c25118c', 'photo-1600566753086-00f18fb6b3ea']
// Принимает либо id фотографии Unsplash, либо готовый абсолютный/относительный URL.
const photoUrl = (id: string, width = 720) => id.startsWith('http') || id.startsWith('/') ? id : `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${width}&q=85`

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, string> = {
    coffee: 'M17 9h1.5a2.5 2.5 0 0 1 0 5H17M3 9h14v6a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4zM6 3v2m3-2v2m3-2v2',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9',
    shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Zm0-13v4m0 3h.01',
    users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm13 10v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
    volume: 'M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a9 9 0 0 1 0 14',
    scan: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3',
    heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z', pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z M12 10a2.5 2.5 0 1 0 0-.01', calendar: 'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z M8 14h3v3H8z', clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z M12 6v6l4 2', filter: 'M4 7h16M7 12h10m-7 5h4 M8 5v4m8 1v4m-4 2v4', search: 'm21 21-4.3-4.3M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z', user: 'M20 21a8 8 0 0 0-16 0m8-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', message: 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z', bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 13h4', arrow: 'M5 12h14m-7-7 7 7-7 7', back: 'm15 18-6-6 6-6M9 12h12', close: 'M18 6 6 18M6 6l12 12', check: 'm5 12 4 4L19 6', plus: 'M12 5v14m-7-7h14', wallet: 'M3 6.5A2.5 2.5 0 0 1 5.5 4H20v16H5.5A2.5 2.5 0 0 1 3 17.5zM3 8h17m-4 5h1', star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z', image: 'M4 4h16v16H4z m4 5h.01M20 15l-5-5L5 20', send: 'm22 2-7 20-4-9-9-4 20-7ZM22 2 11 13', more: 'M5 12h.01M12 12h.01M19 12h.01', home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42', moon: 'M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z', paw: 'M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm8 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm-11 4a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm14 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm-7-2c-3 0-5 4-4 6 1 2 3 0 4 0s3 2 4 0c1-2-1-6-4-6Z',
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] ?? paths.star} /></svg>
}

function routeFor(hash: string): Route {
  const routes: Record<string, Route> = { '': 'home', home: 'home', auth: 'auth', login: 'auth', register: 'auth', browse: 'browse', person: 'person', questionnaire: 'questionnaire', messages: 'messages', listings: 'listings', listing: 'listing', publish: 'publish', profile: 'profile', 'my-listings': 'my-listings', favorites: 'favorites', matches: 'matches', notifications: 'notifications', review: 'review', admin: 'admin' }
  return routes[hash.replace(/^#\/?/, '').split('/')[0]] ?? 'home'
}

const PRIVATE_ROUTES: Route[] = ['browse', 'person', 'questionnaire', 'messages', 'listings', 'listing', 'publish', 'profile', 'my-listings', 'favorites', 'matches', 'notifications', 'review', 'admin']

function App() {
  const { ready, signedIn, user, profile, logout, setProfile } = useAuth()
  const [route, setRoute] = useState<Route>(() => routeFor(window.location.hash))
  const [selected, setSelected] = useState<Person | null>(null)
  const [liked, setLiked] = useState<string[]>([])
  const [toast, setToast] = useState('')
  const [info, setInfo] = useState<InfoKind | null>(null)
  const [candidates, setCandidates] = useState<Person[]>([])
  const [matches, setMatches] = useState<Person[]>([])
  const [chatItems, setChatItems] = useState<ChatItem[]>([])
  const [notifications, setNotifications] = useState<NotificationView[]>([])
  const [listings, setListings] = useState<Listing[]>([])
  const [myListings, setMyListings] = useState<Listing[]>([])
  const [interested, setInterested] = useState<Person[]>([])
  const [favoriteRecords, setFavoriteRecords] = useState<Favorite[]>([])
  const [focusChatId, setFocusChatId] = useState<string | null>(null)
  const go = useCallback((to: string) => { window.location.hash = `/${to}` }, [])
  const notify = useCallback((text: string) => { setToast(text); window.setTimeout(() => setToast(''), 2800) }, [])
  const routeParam = window.location.hash.replace(/^#\/?/, '').split('/')[1] || null
  useEffect(() => { const sync = () => setRoute(routeFor(window.location.hash)); window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync) }, [])
  useEffect(() => { if (ready && !signedIn && PRIVATE_ROUTES.includes(route)) go('auth') }, [ready, signedIn, route, go])
  const reload = useCallback(async () => {
    if (!signedIn) return
    const [c, m, ch, n, l, lr, f, ml] = await Promise.allSettled([
      api.candidates.list(), api.matches.list(), api.chats.list(), api.notifications.list(), api.announcements.list(), api.likes.received(), api.favorites.list(), api.announcements.mine(),
    ])
    if (c.status === 'fulfilled') { setCandidates(c.value.map(candidateToPerson)); setLiked(c.value.filter(item => item.liked).map(item => item.profile.user_id)) }
    if (m.status === 'fulfilled') setMatches(m.value.map(item => matchToPerson(item.peer, profile)))
    if (ch.status === 'fulfilled') setChatItems(ch.value.map(toChatItem))
    if (n.status === 'fulfilled') setNotifications(n.value.map(toNotificationView))
    if (l.status === 'fulfilled') setListings(l.value.map(toListing))
    if (lr.status === 'fulfilled') setInterested(lr.value.map(item => item.from_profile).filter((item): item is Profile => item !== null).map(toPerson))
    if (f.status === 'fulfilled') setFavoriteRecords(f.value)
    if (ml.status === 'fulfilled') setMyListings(ml.value.map(toListing))
  }, [signedIn, profile])
  // Загрузка данных после входа; reload() сам вызывает setState асинхронно (после await).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void reload() }, [reload])
  // Совпадения, чаты и уведомления должны обновляться без перезагрузки страницы.
  useEffect(() => {
    if (!signedIn) return
    const refresh = () => { if (document.visibilityState === 'visible') void reload() }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [signedIn, reload])
  useEffect(() => {
    if (!signedIn) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (['matches', 'messages', 'notifications', 'listings', 'listing', 'my-listings', 'favorites'].includes(route)) void reload()
  }, [route, signedIn, reload])
  const toggleLike = async (id: string) => {
    try {
      if (liked.includes(id)) { await api.likes.unlike(id); setLiked(current => current.filter(item => item !== id)) }
      else {
        const result = await api.likes.like(id)
        setLiked(current => [...current, id])
        if (result.matched) { notify('Взаимный интерес! Чат создан'); void reload() } else notify('Отметка сохранена')
      }
    } catch (error) { notify(errorText(error)) }
  }
  const toggleFavorite = async (home: Listing) => {
    const existing = favoriteRecords.find(item => item.target_type === 'announcement' && item.target_id === home.id)
    try {
      if (existing) {
        await api.favorites.remove(existing.id)
        setFavoriteRecords(current => current.filter(item => item.id !== existing.id))
        notify('Объявление удалено из избранного')
      } else {
        const created = await api.favorites.add('announcement', home.id)
        setFavoriteRecords(current => [...current, created])
        notify('Объявление добавлено в избранное')
      }
    } catch (error) { notify(errorText(error)) }
  }
  const openNotification = (item: NotificationView) => {
    void api.notifications.read(item.id).catch(() => undefined)
    if (item.chatId) { setFocusChatId(item.chatId); go('messages') }
    else go(item.to)
  }
  const openPerson = (person: Person) => { setSelected(person); go('person'); void api.profiles.registerView(person.id).catch(() => undefined) }
  const openListing = (home: Listing) => go(`listing/${home.id}`)
  const markChatRead = useCallback((chatId: string) => setChatItems(current => current.map(chat => chat.id === chatId ? { ...chat, unread: 0 } : chat)), [])
  const handleLogout = () => { logout(); setFocusChatId(null); go('') }
  const accountName = profile?.first_name || user?.email || ''
  const favoriteHomeIds = useMemo(() => new Set(favoriteRecords.filter(item => item.target_type === 'announcement').map(item => item.target_id)), [favoriteRecords])
  const favoritePeople = useMemo(() => candidates.filter(person => liked.includes(person.id)), [candidates, liked])
  const favoriteHomes = useMemo(() => listings.filter(home => favoriteHomeIds.has(home.id)), [listings, favoriteHomeIds])
  if (!ready) return <div className="app-frame"><main className="page-content"><EmptyState title="Загрузка" text="Проверяем вход в аккаунт…" action="Обновить" onClick={() => window.location.reload()} /></main></div>
  if (route === 'home') return <><Landing go={go} onInfo={setInfo} signedIn={signedIn} name={accountName} avatar={profilePhoto(profile)} onLogout={handleLogout} />{info && <InfoModal kind={info} onClose={() => setInfo(null)} />}</>
  if (route === 'auth') return <Auth go={go} onDone={() => go('browse')} />
  return <div className="app-frame"><AppHeader go={go} route={route} signedIn={signedIn} name={accountName} avatar={profilePhoto(profile)} unread={notifications.length} onLogout={handleLogout} /><main className="page-content">
    {route === 'browse' && <Browse key={routeParam === 'map' ? 'map' : 'list'} initialView={routeParam === 'map' ? 'map' : 'list'} people={candidates} homes={listings} interested={interested} liked={liked} onLike={toggleLike} onOpen={openPerson} onOpenListing={openListing} go={go} />}
    {route === 'person' && selected && <PersonPage person={selected} liked={liked.includes(selected.id)} onLike={() => toggleLike(selected.id)} go={go} />}
    {route === 'questionnaire' && <Questionnaire profile={profile} go={go} notify={notify} onSaved={setProfile} />}
    {route === 'messages' && <Messages key={focusChatId ?? 'messages'} chats={chatItems} userId={user?.id ?? ''} focusChatId={focusChatId} go={go} notify={notify} onRead={markChatRead} onReview={(person) => { setSelected(person); go('review') }} />}
    {route === 'listings' && <Listings homes={listings} favoriteIds={favoriteHomeIds} onFavorite={toggleFavorite} onOpen={openListing} go={go} notify={notify} onApplied={reload} />}
    {route === 'listing' && <ListingPage listingId={routeParam} userId={user?.id ?? ''} favorite={favoriteRecords.some(item => item.target_type === 'announcement' && item.target_id === routeParam)} onFavorite={toggleFavorite} go={go} notify={notify} onApplied={reload} />}
    {route === 'publish' && <Publish key={routeParam ?? 'new'} editingId={routeParam} go={go} notify={notify} onPublished={reload} />}
    {route === 'profile' && <MyProfile go={go} onLogout={handleLogout} />}
    {route === 'my-listings' && <MyListings homes={myListings} go={go} notify={notify} onChanged={reload} onOpen={openListing} onLogout={handleLogout} />}
    {route === 'favorites' && <Favorites people={favoritePeople} homes={favoriteHomes} go={go} onOpen={openPerson} onOpenListing={openListing} onUnlike={toggleLike} onFavorite={toggleFavorite} />}
    {route === 'matches' && <Matches people={matches} selfImage={profilePhoto(profile)} profile={profile} homes={listings} go={go} onOpen={openPerson} onOpenListing={openListing} />}
    {route === 'notifications' && <Notifications items={notifications} onOpen={openNotification} onReadAll={() => void api.notifications.readAll().then(reload)} />}
    {route === 'review' && <Review person={selected} go={go} notify={notify} />}
    {route === 'admin' && <AdminPanel go={go} notify={notify} onLogout={handleLogout} />}
  </main>{toast && <div className="toast"><Icon name="check" size={17} />{toast}</div>}</div>
}

function Brand({ go, light = false }: { go: (to: string) => void; light?: boolean }) { return <button className={`brand ${light ? 'brand-light' : ''}`} onClick={() => go('')}>КакДостатьСоседа</button> }
function AppHeader({ go, route, signedIn, name, avatar, unread, onLogout }: { go: (to: string) => void; route: Route; signedIn: boolean; name: string; avatar: string; unread: number; onLogout: () => void }) {
  return <header className="app-header"><Brand go={go} /><nav className="main-nav">{[{ label: 'Найти соседа', to: 'browse' }, { label: 'Объявления', to: 'listings' }, { label: 'Сообщения', to: 'messages' }].map(item => <button key={item.to} className={route === item.to ? 'nav-link active' : 'nav-link'} onClick={() => go(item.to)}>{item.label}</button>)}</nav><div className="header-actions"><button className="icon-button bell-button" aria-label="Уведомления" onClick={() => go('notifications')}><Icon name="bell" />{unread > 0 && <i />}</button><button className="account-button" onClick={() => go('profile')}><img src={avatar} alt="" /><span>{signedIn ? (name || 'Профиль') : 'Войти'}</span></button>{signedIn && <button className="text-button" onClick={onLogout}>Выйти</button>}</div></header>
}

function useReferenceLayout() {
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia('(min-width: 721px)').matches)
  useEffect(() => {
    const viewport = window.matchMedia('(min-width: 721px)')
    const updateLayout = (event: MediaQueryListEvent) => setIsDesktop(event.matches)
    viewport.addEventListener('change', updateLayout)
    return () => viewport.removeEventListener('change', updateLayout)
  }, [])
  return isDesktop
}

/* Координаты блоков заданы в пикселях макета 1440 x 2913: 1 единица = 1 px при ширине макета. */
const at = (x: number, y: number, w: number, h: number): CSSProperties => ({ left: `calc(${x} * var(--u))`, top: `calc(${y} * var(--u))`, width: `calc(${w} * var(--u))`, height: `calc(${h} * var(--u))` })

const interiorPhotos = ['photo-1600210492486-724fe5c67fb0', 'photo-1600607687939-ce8a6c25118c', 'photo-1600566753086-00f18fb6b3ea', 'photo-1497366754035-f200968a6e72']

type ValueCriterion = { label: string; icon: string; image: string; bullets: string[]; w: number }
const valueCriteria: ValueCriterion[] = [
  { label: 'Бюджет', icon: 'wallet', image: interiorPhotos[0], bullets: ['Спокойная атмосфера', 'Можно с животными', 'Без вечеринок'], w: 213 },
  { label: 'Район и метро', icon: 'pin', image: interiorPhotos[1], bullets: ['Рядом метро', 'До 15 минут пешком', 'Один район'], w: 252 },
  { label: 'Режим дня', icon: 'moon', image: interiorPhotos[2], bullets: ['Совпадает график', 'Не мешаем спать', 'Тихие вечера'], w: 227 },
  { label: 'Привычки', icon: 'coffee', image: interiorPhotos[3], bullets: ['Общие привычки', 'Чистота и порядок', 'Уважаем границы'], w: 203 },
  { label: 'Животные', icon: 'paw', image: interiorPhotos[0], bullets: ['Можно с кошкой', 'Можно с собакой', 'Без аллергии'], w: 217 },
  { label: 'Отношение к шуму', icon: 'volume', image: interiorPhotos[1], bullets: ['Тихие вечера', 'Без шумного ремонта', 'Наушники ночью'], w: 291 },
  { label: 'Гости', icon: 'users', image: interiorPhotos[2], bullets: ['Редко гости', 'Предупреждаем заранее', 'Без вечеринок'], w: 200 },
  { label: 'Интересы', icon: 'star', image: interiorPhotos[3], bullets: ['Общие хобби', 'Спорт и прогулки', 'Кино и музыка'], w: 211 },
]

type LandingListing = { title: string; price: string; metro: string; rooms: string; area: string; free: string; photo: string }
const listings: LandingListing[] = [
  { title: 'Комната в 2-комнатной квартире', price: '25 000 ₽ / месяц', metro: 'м. Тульская · 7 минут', rooms: '2 комнаты', area: '54 м²', free: 'Свободна с 15 октября', photo: interiorPhotos[0] },
  { title: 'Комната в 3-комнатной квартире', price: '30 000 ₽ / месяц', metro: 'м. Курская · 5 минут', rooms: '3 комнаты', area: '72 м²', free: 'Свободна с 1 ноября', photo: interiorPhotos[1] },
  { title: 'Студия рядом с метро', price: '38 000 ₽ / месяц', metro: 'м. Таганская · 4 минуты', rooms: '1 комната', area: '32 м²', free: 'Свободна с 20 октября', photo: interiorPhotos[2] },
  { title: 'Комната в 2-комнатной квартире', price: '22 000 ₽ / месяц', metro: 'м. Нагатинская · 9 минут', rooms: '2 комнаты', area: '48 м²', free: 'Свободна с 5 ноября', photo: interiorPhotos[3] },
]

const howSteps = [
  { n: '01', icon: 'user', title: 'Заполни анкету', desc: 'Расскажи о себе и укажи условия будущей аренды.' },
  { n: '02', icon: 'search', title: 'Найди подходящего соседа', desc: 'Используй фильтры и смотри анкеты других пользователей.' },
  { n: '03', icon: 'heart', title: 'Получите совпадение', desc: 'Если интерес взаимный — открывается чат, где можно всё обсудить.' },
]

type InfoKind = 'faq' | 'rules' | 'contacts'
const infoContent: Record<InfoKind, { eyebrow: string; title: string; lead: string; items: { title: string; text: string }[] }> = {
  faq: {
    eyebrow: 'Частые вопросы',
    title: 'Частые вопросы',
    lead: 'Коротко о том, как работает сервис «КакДостатьСоседа».',
    items: [
      { title: 'Как работает подбор соседа?', text: 'Вы заполняете анкету: бюджет, район, метро, режим дня и бытовые привычки. Сервис сравнивает ответы и показывает анкеты людей, с которыми совпадений больше всего.' },
      { title: 'Сколько стоит сервис?', text: 'Поиск соседа и просмотр анкет — бесплатно. Платные опции нужны только для продвижения объявления о свободной комнате.' },
      { title: 'Как проверяются пользователи?', text: 'Мы просим подтверждать почту и телефон, а также вручную проверяем жалобы. Анкеты с недостоверными данными скрываются модерацией.' },
      { title: 'Как учитываются животные?', text: 'В анкете есть отдельный блок про кошек, собак и аллергию. Отметьте свои условия — поиск сразу учтёт их при подборе.' },
      { title: 'Что делать при конфликте?', text: 'Напишите в поддержку через раздел «Контакты». Мы поможем решить спор, а при нарушении правил ограничим доступ нарушителя.' },
    ],
  },
  rules: {
    eyebrow: 'Правила сервиса',
    title: 'Правила',
    lead: 'Несколько простых правил, чтобы поиск соседа был безопасным и спокойным.',
    items: [
      { title: 'Общайтесь уважительно', text: 'Оскорбления, дискриминация и давление запрещены. Грубые сообщения можно отправить на проверку модерации.' },
      { title: 'Указывайте достоверные данные', text: 'Возраст, бюджет и условия аренды должны соответствовать реальности. Недостоверные анкеты скрываются.' },
      { title: 'Только реальные фото', text: 'Загружайте свои фотографии. Чужие изображения и стоковые снимки запрещены.' },
      { title: 'Не публикуйте чужие контакты', text: 'Переписка и обмен контактами — только по обоюдному согласию участников.' },
      { title: 'Без мошенничества', text: 'Запрещено просить предоплату до просмотра квартиры, переводить деньги «за бронь» или использовать сервис для рекламы.' },
      { title: 'Модерация и блокировка', text: 'За нарушение правил мы ограничиваем доступ и удаляем объявления. Пользователи могут пожаловаться на анкету в один клик.' },
    ],
  },
  contacts: {
    eyebrow: 'Связь с сервисом',
    title: 'Контакты',
    lead: 'Поддержка отвечает в рабочее время и помогает с поиском, объявлениями и жалобами.',
    items: [
      { title: 'Почта поддержки', text: 'support@kakdostat-soseda.ru — для вопросов по анкете, объявлениям и оплате.' },
      { title: 'Телефон', text: '8 800 000-00-00 — звонок по России бесплатный, ежедневно с 10:00 до 20:00 (МСК).' },
      { title: 'Телеграм', text: '@kds_support — самый быстрый канал связи, отвечаем в течение рабочего дня.' },
      { title: 'Для партнёров', text: 'partners@kakdostat-soseda.ru — предложения по агентствам и сервисам аренды.' },
      { title: 'Реквизиты', text: 'ООО «КакДостатьСоседа», Москва, ул. Тульская, 15, офис 4. ИНН 7700000000.' },
    ],
  },
}

function InfoModal({ kind, onClose }: { kind: InfoKind; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [onClose])
  const data = infoContent[kind]
  return <div className="info-overlay" onClick={onClose}>
    <section className="info-modal" role="dialog" aria-modal="true" aria-labelledby="info-title" onClick={event => event.stopPropagation()}>
      <header className="info-head">
        <span className="eyebrow">{data.eyebrow}</span>
        <h2 id="info-title">{data.title}</h2>
        <button className="info-close" type="button" onClick={onClose} aria-label="Закрыть окно">✕</button>
      </header>
      <p className="info-lead">{data.lead}</p>
      <div className="info-list">
        {data.items.map(item => <article key={item.title}><b>{item.title}</b><p>{item.text}</p></article>)}
      </div>
      <div className="info-actions"><button className="button button-lime" type="button" onClick={onClose}>Понятно</button></div>
    </section>
  </div>
}
function LandingDesktop({ go, onInfo, signedIn, name, avatar, onLogout }: { go: (to: string) => void; onInfo: (kind: InfoKind) => void; signedIn: boolean; name: string; avatar: string; onLogout: () => void }) {
  const [activeValue, setActiveValue] = useState(0)
  const [slide, setSlide] = useState(0)
  const criterion = valueCriteria[activeValue]
  const listing = listings[slide]
  return <div className="lp">
    <div className="lp-canvas">
      <header className="lp-head">
        <button className="lp-brand" type="button" onClick={() => go('')}>КакДостатьСоседа</button>
        <nav className="lp-nav" aria-label="Основная навигация">
          <button type="button" onClick={() => go('browse')}>Найти соседа</button>
          <button type="button" onClick={() => go('listings')}>Есть жильё</button>
          <a href="#how">Как это работает</a>
        </nav>
        <div className="lp-head-actions">
          {signedIn ? (
            <div className="lp-account-wrap">
              <button className="lp-login account-chip" type="button" onClick={() => go('profile')}><img src={avatar} alt="" /><span>{name || 'Мой профиль'}</span></button>
              <button className="logout-icon-button" type="button" aria-label="Выйти из аккаунта" title="Выйти из аккаунта" onClick={onLogout}><Icon name="logout" size={20} /></button>
            </div>
          ) : (
            <><button className="lp-login" type="button" onClick={() => go('auth')}>Войти</button><button className="lp-register" type="button" onClick={() => go('register')}>Регистрация</button></>
          )}
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-hero-copy">
          <span className="lp-eyebrow">Сервис совместной аренды</span>
          <h1>Найди соседа,<br />с которым<br /><mark>комфортно жить.</mark></h1>
          <p>Подбирай людей по бюджету, району, привычкам<br />и образу жизни — а потом ищите жильё вместе.</p>
          <div className="lp-actions">
            <button className="lp-btn lp-btn-lime" type="button" onClick={() => go('browse')}>Найти соседа. <Icon name="arrow" /></button>
            <button className="lp-btn lp-btn-outline" type="button" onClick={() => go('publish')}>У меня уже есть жильё</button>
          </div>
          <div className="lp-social">
            <div className="avatar-stack">{people.slice(0, 4).map(person => <img key={person.id} src={photoUrl(person.image, 80)} alt="" />)}</div>
            <span>Уже <b>более 5 000 человек</b><br />нашли своих соседей</span>
          </div>
        </div>
        <div className="lp-hero-people">
          <span className="lp-hand">Разные люди<br />одна цель ↘</span>
          {people.slice(0, 2).map((person, index) => <article className={`lp-person lp-person-${index + 1}`} key={person.id}>
            <img src={photoUrl(person.image, 640)} alt={person.name} />
            <button className="lp-heart" type="button" onClick={() => go('browse')} aria-label="Добавить в избранное"><Icon name="heart" /></button>
            <div className="lp-person-info">
              <b>{person.name}, {person.age}</b>
              <span>Ищет соседа</span>
              <span>До {person.budget.toLocaleString('ru-RU')} ₽</span>
              <small><Icon name="pin" size={14} /> {person.district} · {person.metro}</small>
              <div className="tag-row">{person.tags.slice(0, 2).map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
            </div>
          </article>)}
        </div>
      </section>

      <section id="how" className="lp-how">
        <h2>Как это работает?</h2>
        <div className="lp-steps">
          {howSteps.map(step => <article className="lp-step" key={step.n}>
            <div className="lp-step-top"><Icon name={step.icon} size={22} /></div>
            <h3>{step.title}</h3>
            <p>{step.desc}</p>
            <span className="lp-step-num">{step.n}</span>
          </article>)}
        </div>
      </section>

      <section className="lp-values">
        <div className="lp-values-copy">
          <h2>Важно не только,<br />сколько вы готовы платить.</h2>
          <p>Найди человека, с которым совпадают не только<br />бюджет и район, но и бытовые привычки.</p>
          <div className="lp-chips">
            {valueCriteria.map((item, index) => <button key={item.label} type="button" className={`lp-chip${index === activeValue ? ' is-active' : ''}`} style={{ minWidth: `calc(${item.w} * var(--u))` }} onClick={() => setActiveValue(index)} aria-pressed={index === activeValue}><Icon name={item.icon} />{item.label}</button>)}
          </div>
        </div>
        {/* Геометрия фото и карточки задана в CSS (.lp-values-photo, .lp-values-card) от верха секции. */}
        <figure className="lp-values-photo"><img src={photoUrl(criterion.image, 640)} alt="" /></figure>
        <div className="lp-values-card">
          <ul>{criterion.bullets.map(bullet => <li key={bullet}><span className="lp-check"><Icon name="check" /></span>{bullet}</li>)}</ul>
        </div>
      </section>

      <section className="lp-promo">
        <div className="lp-promo-copy">
          <h2>Уже есть квартира?<br />Найди человека<br />на свободную комнату.</h2>
          <p>Размести объявление, расскажи о жилье<br />и найди подходящего соседа.</p>
          <button className="lp-btn lp-btn-lime" type="button" onClick={() => go('publish')}>Разместить объявление <Icon name="arrow" /></button>
        </div>
        <img className="lp-promo-photo" src={photoUrl(listing.photo, 1100)} alt="Квартира для аренды" />
        <div className="lp-badge">{listing.free}</div>
        <div className="lp-listing">
          <b>{listing.title}</b>
          <strong>{listing.price}</strong>
          <span className="lp-listing-row"><Icon name="pin" />{listing.metro}</span>
          <div className="lp-listing-row lp-listing-meta"><span><Icon name="image" />{listing.rooms}</span><span><Icon name="scan" />{listing.area}</span></div>
        </div>
        <button className="lp-arrow lp-arrow-back" type="button" onClick={() => setSlide((slide + listings.length - 1) % listings.length)} aria-label="Предыдущее объявление"><Icon name="back" /></button>
        <button className="lp-arrow lp-arrow-next" type="button" onClick={() => setSlide((slide + 1) % listings.length)} aria-label="Следующее объявление"><Icon name="arrow" /></button>
        <div className="lp-dots" style={at(690, 425, 76, 13)}>
          {listings.map((item, index) => <button key={item.title} type="button" className={`lp-dot${index === slide ? ' is-active' : ''}`} onClick={() => setSlide(index)} aria-label={`Объявление ${index + 1}`} />)}
        </div>
      </section>

      <section className="lp-cta">
        <img className="lp-cta-photo" src={photoUrl('photo-1497366754035-f200968a6e72', 760)} alt="Уютная квартира" />
        <div className="lp-cta-copy">
          <h2>Ну что,<br />ищем соседа?</h2>
          <p>Создай анкету и посмотри, кто ищет жильё вместе с тобой.</p>
          <button className="lp-btn lp-btn-lime" type="button" onClick={() => go('browse')}>Начать поиск <Icon name="arrow" /></button>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-footer-brand">
          <button className="lp-brand lp-brand-light" type="button" onClick={() => go('')}>КакДостатьСоседа</button>
          <p>Сервис поиска соседа для совместной аренды жилья.</p>
          <small>© 2026 КакДостатьСоседа</small>
        </div>
        <div className="lp-footer-col">
          <b>Сервис</b>
          <button type="button" onClick={() => go('browse')}>Найти соседа</button>
          <button type="button" onClick={() => go('listings')}>Есть жильё</button>
          <a href="#how">Как это работает</a>
        </div>
        <div className="lp-footer-col">
          <b>Помощь</b>
          <button type="button" onClick={() => onInfo('faq')}>Частые вопросы</button>
          <button type="button" onClick={() => onInfo('rules')}>Правила</button>
          <button type="button" onClick={() => onInfo('contacts')}>Контакты</button>
        </div>
      </footer>
    </div>
  </div>
}

function Landing({ go, onInfo, signedIn, name, avatar, onLogout }: { go: (to: string) => void; onInfo: (kind: InfoKind) => void; signedIn: boolean; name: string; avatar: string; onLogout: () => void }) {
  const isDesktop = useReferenceLayout()
  if (isDesktop) return <LandingDesktop go={go} onInfo={onInfo} signedIn={signedIn} name={name} avatar={avatar} onLogout={onLogout} />
  return <div className="landing landing-responsive"><header className="landing-header"><Brand go={go} /><nav><button onClick={() => go('browse')}>Найти соседа</button><button onClick={() => go('listings')}>Есть жильё</button><a href="#how">Как это работает</a></nav><div>{signedIn ? <div className="landing-account"><button className="button button-lime small account-chip" onClick={() => go('profile')}><img src={avatar} alt="" />{name || 'Мой профиль'}</button><button className="logout-icon-button" type="button" aria-label="Выйти из аккаунта" title="Выйти из аккаунта" onClick={onLogout}><Icon name="logout" size={19} /></button></div> : <><button className="text-button" onClick={() => go('auth')}>Войти</button><button className="button button-lime small" onClick={() => go('register')}>Регистрация</button></>}</div></header>
      <section className="hero-section"><div className="hero-copy"><span className="eyebrow">Сервис совместной аренды</span><h1>Найди соседа,<br />с которым<br /><mark>комфортно жить.</mark></h1><p>Подбирай людей по бюджету, району, привычкам<br className="desktop-only" /> и образу жизни — а потом ищите жильё вместе.</p><div className="button-row"><button className="button button-lime" onClick={() => go('browse')}>Найти соседа <Icon name="arrow" /></button><button className="button button-outline" onClick={() => go('publish')}>У меня уже есть жильё</button></div><div className="social-proof"><div className="avatar-stack">{people.slice(0, 4).map(person => <img key={person.id} src={photoUrl(person.image, 80)} alt="" />)}</div><span>Уже <b>более 5 000 человек</b><br />нашли своих соседей</span></div></div><div className="hero-people"><span className="hand-note">Разные люди<br />одна цель ↘</span>{people.slice(0, 2).map((person, index) => <article className={`mini-person mini-person-${index + 1}`} key={person.id}><img src={photoUrl(person.image, 520)} alt={person.name} /><button className="float-heart" onClick={() => go('browse')}><Icon name="heart" /></button><div className="mini-person-info"><b>{person.name}, {person.age}</b><span>Ищет соседа</span><span>До {person.budget.toLocaleString('ru-RU')} ₽</span><small><Icon name="pin" size={14} /> {person.district} · {person.metro}</small><div className="tag-row">{person.tags.slice(0, 2).map(tag => <span className="tag" key={tag}>{tag}</span>)}</div></div></article>)}</div></section>
      <section id="how" className="how-section"><h2>Как это работает?</h2><div className="steps-grid">{[{ n: '01', icon: 'user', title: 'Заполни анкету', desc: 'Расскажи о себе и укажи условия будущей аренды.' }, { n: '02', icon: 'search', title: 'Найди подходящего соседа', desc: 'Используй фильтры и смотри анкеты других пользователей.' }, { n: '03', icon: 'heart', title: 'Получите совпадение', desc: 'Если интерес взаимный — открывается чат, где можно всё обсудить.' }].map(step => <article className="step-card" key={step.n}><div className="step-top"><span>{step.n}</span><Icon name={step.icon} size={25} /></div><h3>{step.title}</h3><p>{step.desc}</p></article>)}</div></section>
      <section className="values-section"><div><h2>Важно не только,<br />сколько вы готовы платить.</h2><p>Найди человека, с которым совпадают не только<br />бюджет и район, но и бытовые привычки.</p><div className="value-chips">{[['wallet', 'Бюджет'], ['pin', 'Район и метро'], ['moon', 'Режим дня'], ['paw', 'Животные'], ['message', 'Отношение к шуму'], ['user', 'Гости'], ['star', 'Интересы']].map(([icon, text]) => <span className="value-chip" key={text}><Icon name={icon} size={19} />{text}</span>)}</div></div><img className="values-photo" src={photoUrl(listingPhotos[0], 700)} alt="Уютная квартира" /></section>
      <section className="housing-promo"><div><h2>Уже есть квартира?<br />Найди человека<br />на свободную комнату.</h2><p>Размести объявление, расскажи о жилье<br />и найди подходящего соседа.</p><button className="button button-lime" onClick={() => go('publish')}>Разместить объявление <Icon name="arrow" /></button></div><div className="promo-home"><img src={photoUrl(listingPhotos[0], 700)} alt="Квартира для аренды" /><div className="listing-float"><b>Комната в 2-комнатной квартире</b><strong>25 000 ₽ / месяц</strong><span>м. Тульская · 7 минут</span></div></div></section>
      <section className="last-cta"><img src={photoUrl('photo-1497366754035-f200968a6e72', 600)} alt="Уютный дом" /><div><h2>Ну что,<br />ищем соседа?</h2><p>Создай анкету и посмотри, кто ищет жильё вместе с тобой.</p><button className="button button-lime" onClick={() => go('browse')}>Начать поиск <Icon name="arrow" /></button></div></section>
      <footer className="landing-footer"><div><Brand go={go} light /><p>Сервис поиска соседа для совместной аренды жилья.</p><small>© 2026 КакДостатьСоседа</small></div><div><b>Сервис</b><button onClick={() => go('browse')}>Найти соседа</button><button onClick={() => go('listings')}>Есть жильё</button><a href="#how">Как это работает</a></div><div><b>Помощь</b><button onClick={() => onInfo('faq')}>Частые вопросы</button><button onClick={() => onInfo('rules')}>Правила</button><button onClick={() => onInfo('contacts')}>Контакты</button></div></footer>
    </div>
}


function Auth({ go, onDone }: { go: (to: string) => void; onDone: () => void }) {
  const { login, register } = useAuth()
  const [isRegister, setIsRegister] = useState(() => window.location.hash.includes('register'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    if (!email.trim()) { setError('Укажите электронную почту'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Укажите корректный адрес электронной почты'); return }
    if (password.length < 8) { setError('Пароль должен содержать не менее 8 символов'); return }
    setBusy(true)
    try {
      if (isRegister) await register(email.trim(), password)
      else await login(email.trim(), password)
      onDone()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return <div className="auth-page"><div className="auth-brand"><Brand go={go} /><div className="auth-intro"><h1>Хороший сосед<br />начинается<br />со знакомства.</h1><p>Создай аккаунт, заполни анкету и найди человека,<br />с которым будет комфортно снимать жильё.</p><div className="auth-portraits">{people.slice(0, 2).map(person => <article key={person.id}><img src={photoUrl(person.image, 450)} alt={person.name} /><span>{person.name}, {person.age}</span><small>{person.district} · до {person.budget.toLocaleString('ru-RU')} ₽</small></article>)}</div><div className="auth-steps"><span>♙ Регистрация <b>→</b></span><span>▤ Заполняешь анкету <b>→</b></span><span>♡ Находишь соседа</span></div></div></div><section className="auth-card"><h2>{isRegister ? 'Создать аккаунт' : 'С возвращением!'}</h2><p className="auth-switch">{isRegister ? 'Уже зарегистрированы?' : 'Ещё нет аккаунта?'} <button onClick={() => { setIsRegister(!isRegister); setError('') }}>{isRegister ? 'Войти' : 'Регистрация'}</button></p><form onSubmit={submit} noValidate><label>Электронная почта<input required type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" /></label><label>Пароль<input required type="password" minLength={8} value={password} onChange={event => setPassword(event.target.value)} placeholder="••••••••••" /></label>{error && <p className="auth-error">{error}</p>}<button className="button button-lime auth-submit" type="submit" disabled={busy}>{busy ? 'Подождите…' : isRegister ? 'Зарегистрироваться' : 'Войти'} <Icon name="arrow" /></button></form><div className="auth-note"><span>▤</span><div><b>Дальше — анкета</b><p>Расскажем о тебе и о том, какого соседа ты ищешь.</p></div></div></section></div>
}

function Browse({ people, homes, interested, liked, onLike, onOpen, onOpenListing, go, initialView = 'list' }: { people: Person[]; homes: Listing[]; interested: Person[]; liked: string[]; onLike: (id: string) => void; onOpen: (person: Person) => void; onOpenListing: (home: Listing) => void; go: (to: string) => void; initialView?: 'list' | 'map' }) {
  const [query, setQuery] = useState('')
  const [district, setDistrict] = useState('')
  const [metro, setMetro] = useState('')
  const [maxBudget, setMaxBudget] = useState('')
  const [ageMin, setAgeMin] = useState('')
  const [ageMax, setAgeMax] = useState('')
  const [smoking, setSmoking] = useState('')
  const [pets, setPets] = useState('')
  const [sleep, setSleep] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [sort, setSort] = useState('Совпадению')
  const [viewMode, setViewMode] = useState<'list' | 'map'>(initialView)

  const districts = useMemo(() => [...new Set(people.map(person => person.district).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru')), [people])
  const metroStations = useMemo(() => [...new Set(people.filter(person => !district || person.district === district).map(person => person.metro).filter(value => value && value !== 'метро не указано'))].sort((a, b) => a.localeCompare(b, 'ru')), [people, district])

  const resetFilters = () => {
    setQuery(''); setDistrict(''); setMetro(''); setMaxBudget('')
    setAgeMin(''); setAgeMax(''); setSmoking(''); setPets(''); setSleep('')
  }

  const filtered = useMemo(() => people.filter(person => {
    const matchesQuery = !query.trim() || `${person.name} ${person.city} ${person.district} ${person.metro}`.toLowerCase().includes(query.trim().toLowerCase())
    const matchesDistrict = !district || person.district === district
    const matchesMetro = !metro || person.metro === metro
    const matchesBudget = !maxBudget || person.budget <= Number(maxBudget)
    const matchesAgeMin = !ageMin || person.age >= Number(ageMin)
    const matchesAgeMax = !ageMax || person.age <= Number(ageMax)
    const matchesSmoking = !smoking || (smoking === 'no' ? person.tags.includes('Не курю') : person.tags.includes('Курю'))
    const matchesPets = !pets || (pets === 'no' ? person.tags.includes('Без животных') : person.tags.includes('Есть животные'))
    const matchesSleep = !sleep || person.tags.includes(sleep)
    return matchesQuery && matchesDistrict && matchesMetro && matchesBudget && matchesAgeMin && matchesAgeMax && matchesSmoking && matchesPets && matchesSleep
  }).sort((a, b) => sort === 'Бюджету' ? a.budget - b.budget : b.match - a.match), [people, query, district, metro, maxBudget, ageMin, ageMax, smoking, pets, sleep, sort])

  const filteredHomes = useMemo(() => homes.filter(home => {
    const text = `${home.title} ${home.city} ${home.district} ${home.metro}`.toLowerCase()
    return (!query.trim() || text.includes(query.trim().toLowerCase())) && (!maxBudget || home.price <= Number(maxBudget))
  }), [homes, query, maxBudget])

  const activeCount = [query, district, metro, maxBudget, ageMin, ageMax, smoking, pets, sleep].filter(Boolean).length

  return <>
    <div className="page-heading browse-heading">
      <div><h1>Найди своего соседа</h1><p>Настрой фильтры и посмотри, кто тоже сейчас ищет жильё.</p></div>
      {interested.length > 0 && <button className="interest-banner" onClick={() => go('matches')}><div className="avatar-stack">{interested.slice(0, 3).map(person => <img key={person.id} src={photoUrl(person.image, 70)} alt="" />)}</div><span><b>{interested.length === 1 ? 'Вами заинтересовался 1 человек' : `Вами заинтересовались ${interested.length} ${pluralizeCount(interested.length, 'человек', 'человека', 'человек')}`}</b><small>Посмотреть, кто это <Icon name="arrow" size={14} /></small></span></button>}
    </div>
    <div className="browse-filters">
      <label className="filter-control filter-search"><Icon name="search" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Поиск по имени, городу или метро" /></label>
      <label className="filter-control lime-filter"><Icon name="wallet" /><input type="number" min={0} value={maxBudget} onChange={event => setMaxBudget(event.target.value)} placeholder="Бюджет до, ₽" /></label>
      <button className={`filter-control filter-button ${showFilters ? 'selected' : ''}`} onClick={() => setShowFilters(!showFilters)}><Icon name="filter" /> Все фильтры{activeCount > 0 ? ` (${activeCount})` : ''}</button>
    </div>
    {showFilters && <div className="advanced-filters browse-advanced">
      <label>Район<select value={district} onChange={event => { setDistrict(event.target.value); setMetro('') }}><option value="">Любой район</option>{districts.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
      <label>Метро<select value={metro} onChange={event => setMetro(event.target.value)}><option value="">Любое метро</option>{metroStations.map(item => <option key={item} value={item}>{item}</option>)}</select></label>
      <label>Возраст от<input type="number" min={18} max={99} value={ageMin} onChange={event => setAgeMin(event.target.value)} placeholder="18" /></label>
      <label>Возраст до<input type="number" min={18} max={99} value={ageMax} onChange={event => setAgeMax(event.target.value)} placeholder="99" /></label>
      <label>Курение<select value={smoking} onChange={event => setSmoking(event.target.value)}><option value="">Не важно</option><option value="no">Не курит</option><option value="yes">Курит</option></select></label>
      <label>Животные<select value={pets} onChange={event => setPets(event.target.value)}><option value="">Не важно</option><option value="no">Без животных</option><option value="yes">Есть животные</option></select></label>
      <label>Режим дня<select value={sleep} onChange={event => setSleep(event.target.value)}><option value="">Любой режим</option><option value="Жаворонок">Жаворонок</option><option value="Сова">Сова</option></select></label>
    </div>}
    <div className="results-line">
      <div className="active-filters">
        {district && <button onClick={() => { setDistrict(''); setMetro('') }}>{district} <Icon name="close" size={13} /></button>}
        {metro && <button onClick={() => setMetro('')}>{metro} <Icon name="close" size={13} /></button>}
        {maxBudget && <button onClick={() => setMaxBudget('')}>До {Number(maxBudget).toLocaleString('ru-RU')} ₽ <Icon name="close" size={13} /></button>}
        {(smoking || pets || sleep || ageMin || ageMax || query) && <button className="reset-link" onClick={resetFilters}>Сбросить всё</button>}
      </div>
      <div className="view-mode-toggle"><button className={viewMode === 'list' ? 'selected' : ''} onClick={() => setViewMode('list')}>Список</button><button className={viewMode === 'map' ? 'selected' : ''} onClick={() => setViewMode('map')}>Карта</button></div>
      <div className="results-count">{filtered.length} {pluralizeCount(filtered.length, 'анкета', 'анкеты', 'анкет')} <select className="sort-select" value={sort} onChange={event => setSort(event.target.value)}><option>Совпадению</option><option>Бюджету</option></select></div>
    </div>
    {viewMode === 'map' ? <MapView people={filtered} homes={filteredHomes} liked={liked} onLike={onLike} onOpenPerson={onOpen} onOpenListing={onOpenListing} /> : filtered.length ? <div className="people-grid">{filtered.map(person => <PersonCard key={person.id} person={person} liked={liked.includes(person.id)} onLike={() => onLike(person.id)} onOpen={() => onOpen(person)} />)}</div> : <EmptyState title="Никого не нашли" text="Попробуй изменить фильтры — так появится больше подходящих анкет." action="Сбросить фильтры" onClick={resetFilters} />}
    <div className="browse-foot"><button className="button button-outline" onClick={() => go('questionnaire')}>Заполнить свою анкету <Icon name="arrow" /></button></div>
  </>
}

function PersonCard({ person, liked, onLike, onOpen }: { person: Person; liked: boolean; onLike: () => void; onOpen: () => void }) {
  return <article className="person-card">
    <div className="person-photo">
      <img src={photoUrl(person.image)} alt={person.name} />
      <span className="status-pill">Ищет соседа</span>
      <button aria-label="Мне подходит" className={`heart-button ${liked ? 'is-liked' : ''}`} onClick={onLike}><Icon name="heart" /></button>
    </div>
    <div className="person-card-body">
      <h3>{person.name}, {person.age}</h3>
      <b className="person-budget">до {person.budget.toLocaleString('ru-RU')} ₽ <small>/ мес.</small></b>
      <p className="card-city"><Icon name="pin" size={16} /> {person.city}{person.district ? `, ${person.district}` : ''}</p>
      <p><MetroDots city={person.city} station={person.metro} /> {person.metro}</p>
      <div className="tag-row">{person.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
      <div className="card-actions">
        <button className="button button-outline" onClick={onOpen}>Подробнее</button>
        <button className={`button button-lime ${liked ? 'liked-state' : ''}`} onClick={onLike}>{liked ? <><Icon name="check" /> Вы отметили анкету</> : <>Мне подходит <Icon name="heart" /></>}</button>
      </div>
    </div>
  </article>
}

function PersonPage({ person, liked, onLike, go }: { person: Person; liked: boolean; onLike: () => void; go: (to: string) => void }) {
  return <>
    <button className="back-link" onClick={() => go('browse')}><Icon name="back" size={18} /> Назад к поиску</button>
    <div className="person-detail-top">
      <div className="gallery"><div className="gallery-main"><img src={photoUrl(person.image, 950)} alt={person.name} /></div></div>
      <section className="detail-summary">
        <span className="status-pill">Ищет соседа</span>
        <h1>{person.name}, {person.age}</h1>
        <p><Icon name="pin" /> {person.city}{person.district ? `, ${person.district}` : ''}</p>
        <h2>до {person.budget.toLocaleString('ru-RU')} ₽ <small>/ мес.</small></h2>
        <p><MetroDots city={person.city} station={person.metro} /> {person.metro}</p>
        <div className="tag-row">{person.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
        <button className={`button button-lime full-button ${liked ? 'liked-state' : ''}`} onClick={onLike}>{liked ? 'Вы отметили анкету' : 'Мне подходит'} <Icon name={liked ? 'check' : 'heart'} /></button>
      </section>
    </div>
    <div className="detail-columns">
      <div>
        <section className="content-card"><h2>О себе</h2><p>{person.about}</p></section>
        <section className="content-card">
          <h2>Что ищу</h2>
          <InfoRow icon="wallet" label="Бюджет" value={`до ${person.budget.toLocaleString('ru-RU')} ₽ / мес.`} />
          <InfoRow icon="pin" label="Город" value={person.city} />
          {person.district && <InfoRow icon="pin" label="Район" value={person.district} />}
          <InfoRow icon="pin" label="Метро" value={person.metro} />
        </section>
      </div>
      <div>
        <section className="content-card"><h2>Как я живу</h2><div className="habit-grid">{person.habits && person.habits.length > 0 ? person.habits.map(habit => <div className="habit-card" key={habit.label}><Icon name={habit.icon} /><small>{habit.label}</small><b>{habit.value}</b></div>) : <p className="muted">Пользователь пока не заполнил этот раздел.</p>}</div></section>
      </div>
    </div>
    <section className="match-cta">
      <div><h2>Кажется, вам по пути?</h2><p>Если {person.name} тоже отметит вашу анкету, у вас появится общий чат.</p></div>
      <button className="button button-lime" onClick={onLike}>{liked ? 'Вы отметили анкету' : 'Мне подходит'} <Icon name="heart" /></button>
    </section>
  </>
}

function InfoRow({ icon, label, value }: { icon: string; label: string; value: string }) { return <div className="info-row"><Icon name={icon} /><span>{label}</span><b>{value}</b></div> }

const INTEREST_TO_HOBBY: Record<string, string> = {
  'Кино': 'films',
  'Музыка': 'music',
  'Спорт': 'sports',
  'Чтение': 'reading',
  'Игры': 'gaming',
  'Книги': 'books',
  'Фотография': 'photography',
  'Готовка': 'cooking',
  'Искусство': 'arts',
  'Настолки': 'table_games',
  'Путешествия': 'travel',
  'Прогулки': 'walking',
  'Танцы': 'dancing',
  'Пение': 'singing',
}
const INTEREST_OPTIONS = Object.keys(INTEREST_TO_HOBBY)

function interestsFromProfile(profile: Profile | null): string[] {
  if (!profile?.hobbies) return []
  const hobbies = profile.hobbies as unknown as Record<string, boolean>
  return INTEREST_OPTIONS.filter(interest => Boolean(hobbies[INTEREST_TO_HOBBY[interest]]))
}

function hobbiesFromInterests(interests: string[]): Record<string, boolean> {
  const result: Record<string, boolean> = {}
  for (const key of Object.values(INTEREST_TO_HOBBY)) result[key] = false
  for (const interest of interests) { const key = INTEREST_TO_HOBBY[interest]; if (key) result[key] = true }
  return result
}

// Блоки раздела «Как ты живёшь»: в каждом — только один вариант ответа.
const HABIT_FIELDS: { key: string; title: string; options: string[] }[] = [
  { key: 'sleep', title: 'Режим дня', options: ['Жаворонок', 'Сова', 'Без разницы'] },
  { key: 'smoking', title: 'Курение', options: ['Не курю', 'Курю', 'Без разницы'] },
  { key: 'pets', title: 'Животные', options: ['Нет', 'Есть', 'Не важно'] },
  { key: 'noise', title: 'Отношение к шуму', options: ['Люблю тишину', 'Не против шума', 'Без разницы'] },
  { key: 'guests', title: 'Гости', options: ['Редко', 'Иногда', 'Часто'] },
]

function habitsFromProfile(profile: Profile | null): Record<string, string> {
  const habits = profile?.bad_habits
  if (!habits) return { sleep: '', smoking: '', pets: '', noise: '', guests: '' }
  return {
    sleep: habits.sleep_mode === 'early' ? 'Жаворонок' : 'Сова',
    smoking: habits.smoking ? 'Курю' : 'Не курю',
    pets: habits.pets ? 'Есть' : 'Нет',
    noise: habits.noise_preference === 'quiet' ? 'Люблю тишину' : 'Не против шума',
    guests: habits.guests ? 'Иногда' : 'Редко',
  }
}

function Questionnaire({ profile, go, notify, onSaved }: { profile: Profile | null; go: (to: string) => void; notify: (text: string) => void; onSaved: (profile: Profile) => void }) {
  const [firstName, setFirstName] = useState(profile?.first_name ?? '')
  const [age, setAge] = useState(profile ? String(profile.age) : '')
  const [gender, setGender] = useState<'male' | 'female'>(profile?.gender ?? 'female')
  const [city, setCity] = useState(profile?.city ?? '')
  const [district, setDistrict] = useState(profile?.district ?? '')
  const [metro, setMetro] = useState(profile?.metro_station ?? '')
  const [about, setAbout] = useState(profile?.bio ?? '')
  const [interests, setInterests] = useState<string[]>(() => interestsFromProfile(profile))
  const [habits, setHabits] = useState<Record<string, string>>(() => habitsFromProfile(profile))
  const [budgetMax, setBudgetMax] = useState(profile?.preferences ? String(profile.preferences.budget_max) : '')
  const [busy, setBusy] = useState(false)
  const [photoUrl, setPhotoUrl] = useState(profile?.photo_url ?? '')
  const [uploading, setUploading] = useState(false)
  const metroOptions = getMetroStations(city)
  const toggle = (list: string[], setList: (items: string[]) => void, value: string) => setList(list.includes(value) ? list.filter(item => item !== value) : [...list, value])
  const setHabit = (key: string, value: string) => setHabits(current => ({ ...current, [key]: value }))
  const onPhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setUploading(true)
    try { const result = await api.uploads.image(file); setPhotoUrl(result.url); notify('Фото загружено') }
    catch (error) { notify(errorText(error)) }
    finally { setUploading(false); event.target.value = '' }
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const validationError = !firstName.trim() ? 'Укажите имя' : !age || Number(age) < 18 || Number(age) > 99 ? 'Укажите возраст от 18 до 99 лет' : !city ? 'Выберите город' : budgetMax && Number(budgetMax) < 0 ? 'Бюджет не может быть отрицательным' : ''
    if (validationError) { notify(validationError); return }
    setBusy(true)
    try {
      const metroValue = metroOptions.length > 0 ? metro : ''
      const payload = {
        first_name: firstName.trim(),
        age: Number(age),
        gender,
        city,
        district: district.trim(),
        metro_station: metroValue,
        minutes_to_metro: null,
        bio: about.trim() || null,
        photo_url: photoUrl || null,
        hobbies: hobbiesFromInterests(interests),
        bad_habits: { smoking: habits.smoking === 'Курю', pets: habits.pets === 'Есть', sleep_mode: habits.sleep === 'Сова' ? 'late' : 'early', noise_preference: habits.noise === 'Не против шума' ? 'loud' : 'quiet', guests: habits.guests === 'Иногда' || habits.guests === 'Часто' },
      }
      if (profile) await api.profiles.update(payload)
      else await api.profiles.create(payload)
      const preferences: Preferences = {
        age_min: 18,
        age_max: 99,
        gender_preference: 'any',
        budget_max: Number(budgetMax) || 0,
        city_preference: city,
        district_preference: district.trim() ? [district.trim()] : [],
        metro_preference: metroValue ? [metroValue] : [],
        smoking_preference: habits.smoking === 'Курю' ? 'yes' : 'no',
        pets_preference: habits.pets === 'Есть' ? 'yes' : 'no',
        guests_preference: 'any',
        sleep_mode_preference: habits.sleep === 'Сова' ? 'late' : 'early',
        noise_preference: habits.noise === 'Не против шума' ? 'loud' : 'quiet',
      }
      await api.profiles.savePreferences(preferences)
      onSaved(await api.profiles.me())
      notify('Анкета сохранена')
    } catch (error) { notify(errorText(error)) }
    finally { setBusy(false) }
  }
  return <form className="questionnaire" onSubmit={submit} noValidate>
    <div className="page-heading"><div><h1>Расскажи о себе</h1><p>Чем подробнее анкета, тем проще найти человека с похожими условиями и образом жизни.</p></div></div>
    <section className="form-section">
      <h2>Основная информация</h2>
      <div className="main-info-form">
        <div className="photo-upload"><img src={photoUrl ? mediaUrl(photoUrl) : PROFILE_PLACEHOLDER} alt="Ваше фото" /><label className="photo-upload-button" aria-label="Загрузить фото"><Icon name={uploading ? 'scan' : 'plus'} size={18} /><input type="file" accept="image/*" onChange={onPhotoChange} hidden /></label></div>
        <label>Имя<input required value={firstName} onChange={event => setFirstName(event.target.value)} /></label>
        <label>Возраст<select required value={age} onChange={event => setAge(event.target.value)}><option value="">Выберите</option>{Array.from({ length: 82 }, (_, i) => <option key={i + 18} value={i + 18}>{i + 18}</option>)}</select></label>
        <label>Пол<select value={gender} onChange={event => setGender(event.target.value as 'male' | 'female')}><option value="female">Женский</option><option value="male">Мужской</option></select></label>
        <label>Город<SearchableSelect value={city} options={CITIES} onChange={value => { setCity(value); setMetro('') }} placeholder="Начните вводить город" ariaLabel="Город" /></label>
        <label>Район<input value={district} onChange={event => setDistrict(event.target.value)} placeholder="Можно не указывать" /></label>
        <label>Метро{metroOptions.length > 0 ? <SearchableSelect value={metro} options={metroOptions} onChange={setMetro} placeholder="Начните вводить станцию" ariaLabel="Станция метро" renderOption={option => <span className="metro-option"><MetroDots city={city} station={option} />{option}</span>} /> : <input value="" readOnly disabled placeholder={city ? 'В этом городе нет метро' : 'Сначала выберите город'} />}</label>
        <label>Бюджет на аренду, ₽<input type="number" min={0} value={budgetMax} onChange={event => setBudgetMax(event.target.value)} placeholder="Например, 35000" /></label>
        <label className="about-field">О себе<textarea value={about} maxLength={500} onChange={event => setAbout(event.target.value)} /><small>{about.length}/500</small></label>
      </div>
    </section>
    <section className="form-section"><h2>Как ты живёшь</h2><div className="habits-form-grid">{HABIT_FIELDS.map(field => <fieldset key={field.key}><legend>{field.title}</legend><div>{field.options.map(option => <button type="button" key={option} className={habits[field.key] === option ? 'choice active' : 'choice'} onClick={() => setHabit(field.key, option)}>{option}</button>)}</div></fieldset>)}</div></section>
    <section className="form-section"><h2>Интересы</h2><p className="muted">Выбери, что тебе близко. Это поможет найти людей с общими увлечениями.</p><div className="interest-options">{INTEREST_OPTIONS.map(item => <button type="button" key={item} className={interests.includes(item) ? 'choice active' : 'choice'} onClick={() => toggle(interests, setInterests, item)}>{item}</button>)}</div></section>
    <div className="form-actions"><button type="button" className="button button-outline" onClick={() => go('profile')}>Отмена</button><button type="submit" className="button button-lime" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить анкету'}</button></div>
  </form>
}

function Messages({ chats, userId, focusChatId, go, notify, onRead, onReview }: { chats: ChatItem[]; userId: string; focusChatId: string | null; go: (to: string) => void; notify: (text: string) => void; onRead: (chatId: string) => void; onReview: (person: Person) => void }) {
  const [activeId, setActiveId] = useState<string | null>(() => focusChatId)
  const [draft, setDraft] = useState('')
  const [chatQuery, setChatQuery] = useState('')
  const [history, setHistory] = useState<Message[]>([])
  const activeChat = chats.find(chat => chat.id === activeId) ?? chats[0]
  const activeChatId = activeChat?.id
  useEffect(() => {
    if (!activeChatId) return
    let cancelled = false
    void api.chats.messages(activeChatId).then(items => { if (!cancelled) setHistory(items) }).catch(error => notify(errorText(error)))
    void api.chats.markRead(activeChatId).catch(() => undefined)
    // Открытый (прочитанный) чат перестаёт показывать счётчик непрочитанных во всём приложении.
    onRead(activeChatId)
    return () => { cancelled = true }
  }, [activeChatId, notify, onRead])
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const content = draft.trim()
    if (!content || !activeChat) return
    setDraft('')
    try { const savedMessage = await api.chats.send(activeChat.id, content); setHistory(current => [...current, savedMessage]) }
    catch (error) { notify(errorText(error)) }
  }
  if (!activeChat) return <><div className="page-heading"><div><span className="eyebrow">Общение</span><h1>Сообщения</h1><p>Диалоги появляются после взаимного интереса или принятой заявки.</p></div></div><EmptyState title="Пока нет диалогов" text="Найдите совпадение в ленте анкет, чтобы начать общение." action="К поиску соседей" onClick={() => go('browse')} /></>
  return <div className="messenger"><aside className="chat-sidebar"><h1>Сообщения</h1><label className="chat-search"><Icon name="search" size={17} /><input value={chatQuery} onChange={event => setChatQuery(event.target.value)} placeholder="Поиск" /></label><div className="chat-list">{chats.filter(chat => chat.name.toLowerCase().includes(chatQuery.toLowerCase())).map(chat => <button className={`chat-preview ${activeChat.id === chat.id ? 'active' : ''}`} key={chat.id} onClick={() => setActiveId(chat.id)}><img src={chat.image} alt="" /><span className="chat-preview-copy"><b>{chat.name}, {chat.age}</b><small>{chat.snippet}</small></span><span className="chat-time">{chat.time}{chat.unread > 0 && <i>{chat.unread}</i>}</span></button>)}</div></aside><section className="chat-window"><header className="chat-top"><img src={activeChat.image} alt="" /><div><b>{activeChat.name}, {activeChat.age}</b><small><i /> Вы совпали</small></div><button className="button button-outline review-link" onClick={() => activeChat.person ? onReview(activeChat.person) : notify('Не удалось определить пользователя для отзыва')}>Оставить отзыв</button><button className="icon-button" aria-label="Обновить" onClick={() => void api.chats.messages(activeChat.id).then(setHistory)}><Icon name="scan" /></button></header><div className="chat-messages"><div className="match-message">🎉 <span><b>У вас совпадение!</b><small>Вы оба отметили анкеты друг друга. Теперь можно обсудить совместную аренду.</small></span></div>{history.length === 0 && <small className="date-divider">Сообщений пока нет — напишите первым.</small>}{history.map(message => <div className={`bubble-row ${message.sender_id === userId ? 'outgoing' : 'incoming'}`} key={message.id}>{message.sender_id !== userId && <img src={activeChat.image} alt="" />}<p>{message.content}<time>{message.is_read ? '✓✓' : '✓'}</time></p></div>)}</div><form className="chat-compose" onSubmit={send}><button type="button" className="icon-button" aria-label="Добавить вложение"><Icon name="plus" /></button><input value={draft} onChange={event => setDraft(event.target.value)} placeholder="Написать сообщение..." /><button type="submit" className="send-button" aria-label="Отправить"><Icon name="send" /></button></form></section></div>
}

function formatPublishedDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'дата не указана'
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
}

function roomsSummary(home: Listing): string {
  if (home.rooms === 0) return 'Студия'
  if (home.rentalType === 'apartment') {
    return `${home.rooms} ${pluralizeCount(home.rooms, 'комната', 'комнаты', 'комнат')}`
  }
  return `${home.rooms} ${pluralizeCount(home.rooms, 'свободная комната', 'свободные комнаты', 'свободных комнат')}`
}

function rentalTypeLabel(home: Listing): string {
  return home.rentalType === 'apartment' ? 'Сдаётся квартира' : 'Сдаётся комната'
}

function ListingGallery({ photos, title }: { photos: string[]; title: string }) {
  const list = photos.length > 0 ? photos : [LISTING_PLACEHOLDER]
  const [index, setIndex] = useState(0)
  const [open, setOpen] = useState(false)
  const prev = () => setIndex(current => (current + list.length - 1) % list.length)
  const next = () => setIndex(current => (current + 1) % list.length)
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
      if (event.key === 'ArrowLeft') previewPrev()
      if (event.key === 'ArrowRight') previewNext()
    }
    const previewPrev = () => setIndex(current => (current + list.length - 1) % list.length)
    const previewNext = () => setIndex(current => (current + 1) % list.length)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [open, list.length])
  return <>
    <div className="listing-gallery">
      <div className="listing-gallery-main" onClick={() => setOpen(true)} role="button" tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') setOpen(true) }} aria-label="Открыть фото на весь экран">
        <img src={list[Math.min(index, list.length - 1)]} alt={title} />
        {list.length > 1 && <><button type="button" className="gallery-nav prev" onClick={event => { event.stopPropagation(); prev() }} aria-label="Предыдущее фото"><Icon name="back" /></button><button type="button" className="gallery-nav next" onClick={event => { event.stopPropagation(); next() }} aria-label="Следующее фото"><Icon name="arrow" /></button><span className="gallery-counter">{Math.min(index, list.length - 1) + 1} / {list.length}</span></>}
        <span className="gallery-zoom"><Icon name="scan" size={15} /> Развернуть</span>
      </div>
      {list.length > 1 && <div className="gallery-thumbs">{list.map((photo, photoIndex) => <button type="button" key={`${photo}-${photoIndex}`} className={photoIndex === index ? 'active' : ''} onClick={() => setIndex(photoIndex)} aria-label={`Фото ${photoIndex + 1}`}><img src={photo} alt={`${title}: фото ${photoIndex + 1}`} /></button>)}</div>}
    </div>
    {open && <div className="lightbox" onClick={() => setOpen(false)} role="dialog" aria-modal="true" aria-label="Просмотр фотографий">
      <button className="lightbox-close" type="button" onClick={() => setOpen(false)} aria-label="Закрыть">✕</button>
      {list.length > 1 && <button className="lightbox-nav prev" type="button" onClick={event => { event.stopPropagation(); prev() }} aria-label="Предыдущее фото"><Icon name="back" size={28} /></button>}
      <img src={list[Math.min(index, list.length - 1)]} alt={title} onClick={event => event.stopPropagation()} />
      {list.length > 1 && <button className="lightbox-nav next" type="button" onClick={event => { event.stopPropagation(); next() }} aria-label="Следующее фото"><Icon name="arrow" size={28} /></button>}
      {list.length > 1 && <span className="lightbox-counter">{Math.min(index, list.length - 1) + 1} / {list.length}</span>}
    </div>}
  </>
}

function ListingCard({ home, isFavorite, onFavorite, onApply, onOpen, showApply = true, showFavorite = true, showMeta = false, actions }: { home: Listing; isFavorite: boolean; onFavorite: () => void; onApply?: () => void; onOpen?: () => void; showApply?: boolean; showFavorite?: boolean; showMeta?: boolean; actions?: ReactNode }) {
  return <article className={`listing-card${home.hidden ? ' is-hidden' : ''}`}>
    <div className="listing-image">
      <img src={photoUrl(home.image, 750)} alt={home.title} className={onOpen ? 'clickable' : ''} onClick={onOpen} />
      <span className="status-pill">{home.hidden ? 'Скрыто' : home.moveInDate !== 'не указана' ? `Свободна с ${home.moveInDate}` : 'Свободна'}</span>
      {home.photos.length > 1 && <span className="photo-count"><Icon name="image" size={14} /> {home.photos.length}</span>}
      {showFavorite && <button className={`heart-button ${isFavorite ? 'is-liked' : ''}`} aria-label={isFavorite ? 'Удалить объявление из избранного' : 'Сохранить объявление в избранное'} onClick={onFavorite}><Icon name="heart" /></button>}
    </div>
    <div className="listing-info">
      <h3><button type="button" className="card-title-button" onClick={onOpen} disabled={!onOpen}>{home.title}</button></h3>
      <b className="listing-price">{home.price.toLocaleString('ru-RU')} ₽ <small>/ месяц</small></b>
      <p className="card-city"><Icon name="pin" size={16} /> {home.city}{home.district ? `, ${home.district}` : ''}</p>
      <p><MetroDots city={home.city} station={home.metro} /> {home.metro}{home.minutes != null ? ` · ${home.minutes} мин.` : ''}</p>
      <p><Icon name="home" size={16} /> {roomsSummary(home)} · {home.area} м²</p>
      <p className="listing-type-line">{rentalTypeLabel(home)}</p>
      {showMeta && <p className="listing-meta"><Icon name="calendar" size={15} /> Опубликовано {formatPublishedDate(home.createdAt)} · Откликов: {home.applicationsCount}</p>}
      <div className="tag-row">{home.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
      {actions && <div className="listing-actions">{actions}</div>}
      {showApply && onApply && <button className="button button-lime full-button" onClick={onApply}>Откликнуться <Icon name="arrow" /></button>}
    </div>
  </article>
}

function Listings({ homes, favoriteIds, onFavorite, onOpen, go, notify, onApplied }: { homes: Listing[]; favoriteIds: Set<string>; onFavorite: (home: Listing) => void; onOpen: (home: Listing) => void; go: (to: string) => void; notify: (text: string) => void; onApplied: () => void }) {
  const [filter, setFilter] = useState<'all' | 'room' | 'apartment'>('all')
  const [query, setQuery] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [petsFilter, setPetsFilter] = useState<'all' | 'yes' | 'no'>('all')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filterOptions: { value: 'all' | 'room' | 'apartment'; label: string }[] = [
    { value: 'all', label: 'Все объявления' },
    { value: 'room', label: 'Ищу комнату' },
    { value: 'apartment', label: 'Ищу квартиру' },
  ]
  const applyTo = async (home: Listing) => {
    try { await api.announcements.apply(home.id, DEFAULT_APPLICATION_MESSAGE); notify('Заявка отправлена. Чат с владельцем создан.'); onApplied() }
    catch (error) { notify(errorText(error)) }
  }
  const resetListingsFilters = () => {
    setFilter('all'); setQuery(''); setMaxPrice(''); setPetsFilter('all')
  }
  const filteredHomes = homes.filter(home => {
    const matchesType = filter === 'all' || home.rentalType === filter
    const text = `${home.title} ${home.city} ${home.district} ${home.metro}`.toLowerCase()
    const matchesQuery = !query.trim() || text.includes(query.trim().toLowerCase())
    const matchesPrice = !maxPrice || home.price <= Number(maxPrice)
    const matchesPets = petsFilter === 'all' || (petsFilter === 'yes' ? home.petsAllowed === true : home.petsAllowed !== true)
    return matchesType && matchesQuery && matchesPrice && matchesPets
  })
  const hasActiveFilters = filter !== 'all' || query.trim() !== '' || maxPrice !== '' || petsFilter !== 'all'
  return <>
    <div className="page-heading">
      <div><span className="eyebrow">Жильё от участников сообщества</span><h1>Объявления о жилье</h1><p>Найди комнату или квартиру для аренды.</p></div>
      <button className="button button-lime" onClick={() => go('publish')}><Icon name="plus" /> Разместить объявление</button>
    </div>
    <div className="listing-toolbar">
      <div className="segmented">{filterOptions.map(item => <button className={filter === item.value ? 'selected' : ''} key={item.value} onClick={() => setFilter(item.value)}>{item.label}</button>)}</div>
      <label className="listing-search"><Icon name="search" size={18} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Город, район или метро" /></label>
      <button className={`button button-outline ${filtersOpen ? 'selected' : ''}`} onClick={() => setFiltersOpen(!filtersOpen)}><Icon name="filter" /> Фильтры</button>
    </div>
    {filtersOpen && <div className="advanced-filters listing-advanced-filters">
      <label>Максимальная стоимость<input type="number" min={0} value={maxPrice} onChange={event => setMaxPrice(event.target.value)} placeholder="Например, 40000" /></label>
      <label>Животные<select value={petsFilter} onChange={event => setPetsFilter(event.target.value as 'all' | 'yes' | 'no')}><option value="all">Не важно</option><option value="yes">Можно с животными</option><option value="no">Без животных</option></select></label>
    </div>}
    <div className="results-line">
      <div className="active-filters">
        {maxPrice && <button onClick={() => setMaxPrice('')}>До {Number(maxPrice).toLocaleString('ru-RU')} ₽ <Icon name="close" size={13} /></button>}
        {petsFilter !== 'all' && <button onClick={() => setPetsFilter('all')}>{petsFilter === 'yes' ? 'Можно с животными' : 'Без животных'} <Icon name="close" size={13} /></button>}
        {hasActiveFilters && <button className="reset-link" onClick={resetListingsFilters}>Сбросить всё</button>}
      </div>
      <div className="results-count">{filteredHomes.length} {pluralizeCount(filteredHomes.length, 'объявление', 'объявления', 'объявлений')}</div>
    </div>
    {filteredHomes.length === 0 ? <EmptyState title="Объявлений нет" text="По этому запросу пока ничего не найдено." action="Сбросить поиск" onClick={resetListingsFilters} /> : <div className="listing-grid">{filteredHomes.map(home => <ListingCard key={home.id} home={home} isFavorite={favoriteIds.has(home.id)} onFavorite={() => onFavorite(home)} onOpen={() => onOpen(home)} onApply={() => void applyTo(home)} />)}</div>}
  </>
}

function ListingPage({ listingId, userId, favorite, onFavorite, go, notify, onApplied }: { listingId: string | null; userId: string; favorite: boolean; onFavorite: (home: Listing) => void; go: (to: string) => void; notify: (text: string) => void; onApplied: () => void | Promise<void> }) {
  const [home, setHome] = useState<Listing | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!listingId) { setError('Объявление не найдено'); setLoading(false); return }
    let cancelled = false
    setLoading(true)
    void api.announcements.get(listingId)
      .then(item => { if (!cancelled) { setHome(toListing(item)); setError('') } })
      .catch(err => { if (!cancelled) setError(errorText(err)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [listingId])
  if (loading) return <EmptyState title="Загрузка" text="Открываем объявление…" action="К объявлениям" onClick={() => go('listings')} />
  if (error || !home) return <><button className="back-link" onClick={() => go('listings')}><Icon name="back" size={18} /> К объявлениям</button><EmptyState title="Объявление недоступно" text={error || 'Объявление не найдено'} action="К объявлениям" onClick={() => go('listings')} /></>
  const isOwner = home.userId === userId
  const applyTo = async () => {
    try { await api.announcements.apply(home.id, DEFAULT_APPLICATION_MESSAGE); notify('Заявка отправлена. Чат с владельцем создан.'); await onApplied() }
    catch (err) { notify(errorText(err)) }
  }
  return <>
    <button className="back-link" onClick={() => go(isOwner ? 'my-listings' : 'listings')}><Icon name="back" size={18} /> {isOwner ? 'К моим объявлениям' : 'К объявлениям'}</button>
    <div className="listing-detail">
      <ListingGallery photos={home.photos} title={home.title} />
      <section className="listing-detail-info content-card">
        <div className="listing-detail-badges">
          <span className="status-pill">{home.hidden ? 'Скрыто' : home.moveInDate !== 'не указана' ? `Свободна с ${home.moveInDate}` : 'Свободна'}</span>
          <span className="rental-pill">{rentalTypeLabel(home)}</span>
        </div>
        <h1>{home.title}</h1>
        <b className="listing-detail-price">{home.price.toLocaleString('ru-RU')} ₽ <small>/ месяц</small></b>
        <div className="listing-detail-facts">
          <p><Icon name="pin" size={17} /> {home.city}{home.district ? `, ${home.district}` : ''}</p>
          <p><MetroDots city={home.city} station={home.metro} /> {home.metro}{home.minutes != null ? ` · ${home.minutes} мин.` : ''}</p>
          {home.street && <p><Icon name="home" size={17} /> {home.street}{home.houseNumber ? `, ${home.houseNumber}` : ''}</p>}
          <p><Icon name="home" size={17} /> {roomsSummary(home)} · {home.area} м²</p>
          <p><Icon name="calendar" size={17} /> Заселение: {home.moveInDateIso ? `${home.moveInDate}` : 'дата не указана'}</p>
          <p><Icon name="clock" size={17} /> Опубликовано {formatPublishedDate(home.createdAt)} · Откликов: {home.applicationsCount}</p>
        </div>
        {home.description && <div className="listing-detail-description"><h2>Описание</h2><p>{home.description}</p></div>}
        {home.tags.length > 0 && <div className="tag-row">{home.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>}
        <div className="listing-detail-actions">
          {isOwner ? <><button className="button button-lime" onClick={() => go(`publish/${home.id}`)}>Редактировать объявление</button><button className="button button-outline" onClick={() => void onFavorite(home)}><Icon name="heart" /> {favorite ? 'Убрать из избранного' : 'В избранное'}</button></> : <><button className="button button-lime" onClick={() => void applyTo()}>Откликнуться <Icon name="arrow" /></button><button className="button button-outline" onClick={() => onFavorite(home)}><Icon name="heart" /> {favorite ? 'Убрать из избранного' : 'В избранное'}</button></>}
        </div>
      </section>
    </div>
  </>
}

function MyListings({ homes, go, notify, onChanged, onOpen, onLogout }: { homes: Listing[]; go: (to: string) => void; notify: (text: string) => void; onChanged: () => void | Promise<void>; onOpen: (home: Listing) => void; onLogout: () => void }) {
  const [deleteTarget, setDeleteTarget] = useState<Listing | null>(null)
  const [deleting, setDeleting] = useState(false)
  const toggleHidden = async (home: Listing) => {
    try {
      await api.announcements.update(home.id, { hidden: !home.hidden })
      notify(home.hidden ? 'Объявление снова опубликовано' : 'Объявление скрыто')
      await onChanged()
    } catch (error) { notify(errorText(error)) }
  }
  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.announcements.remove(deleteTarget.id)
      notify('Объявление удалено')
      setDeleteTarget(null)
      await onChanged()
    } catch (error) { notify(errorText(error)) }
    finally { setDeleting(false) }
  }
  return <>
    <div className="page-heading"><div><span className="eyebrow">Личный кабинет</span><h1>Мои объявления</h1><p>Редактируйте, скрывайте или удаляйте свои объявления.</p></div><button className="button button-lime" onClick={() => go('publish')}><Icon name="plus" /> Разместить объявление</button></div>
    <div className="my-profile-layout">
      <ProfileMenu active="my-listings" go={go} onLogout={onLogout} />
      <section className="content-card my-listings-card">
        {homes.length === 0 ? <EmptyState title="У вас пока нет объявлений" text="Разместите первое объявление — и оно появится здесь." action="Разместить объявление" onClick={() => go('publish')} /> : <div className="listing-grid my-listings-grid">{homes.map(home => <ListingCard key={home.id} home={home} isFavorite={false} onFavorite={() => undefined} onOpen={() => onOpen(home)} showFavorite={false} showApply={false} showMeta actions={<>
          <button className="button button-outline small" onClick={() => go(`publish/${home.id}`)}>Редактировать</button>
          <button className="button button-outline small" onClick={() => void toggleHidden(home)}>{home.hidden ? 'Показать' : 'Скрыть'}</button>
          <button className="button button-danger small" onClick={() => setDeleteTarget(home)}>Удалить</button>
        </>} />)}</div>}
      </section>
    </div>
    {deleteTarget && <div className="confirm-overlay" onClick={() => { if (!deleting) setDeleteTarget(null) }}>
      <section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-listing-title" onClick={event => event.stopPropagation()}>
        <h2 id="delete-listing-title">Удалить объявление?</h2>
        <p>Объявление «{deleteTarget.title}» и все его фотографии будут удалены без возможности восстановления.</p>
        <div className="form-actions">
          <button className="button button-outline" type="button" disabled={deleting} onClick={() => setDeleteTarget(null)}>Отмена</button>
          <button className="button button-danger" type="button" disabled={deleting} onClick={() => void confirmDelete()}>{deleting ? 'Удаляем…' : 'Удалить'}</button>
        </div>
      </section>
    </div>}
  </>
}

function Publish({ editingId, go, notify, onPublished }: { editingId: string | null; go: (to: string) => void; notify: (text: string) => void; onPublished: () => void | Promise<void> }) {
  const [form, setForm] = useState({
    title: '',
    rental_type: 'room' as 'room' | 'apartment',
    room_price: '',
    total_rooms: '',
    area: '',
    move_in_date: '',
    city: '',
    street: '',
    house_number: '',
    district: '',
    metro_station: '',
    minutes_to_metro: '',
    description: '',
  })
  const [photos, setPhotos] = useState<string[]>([])
  const [petsAllowed, setPetsAllowed] = useState(false)
  const [baseRules, setBaseRules] = useState<Listing['rules']>(null)
  const [uploading, setUploading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(Boolean(editingId))
  const metroOptions = getMetroStations(form.city)
  const isApartment = form.rental_type === 'apartment'
  const update = (field: keyof typeof form, value: string) => setForm(current => ({ ...current, [field]: value, ...(field === 'city' ? { metro_station: '' } : {}) }))

  useEffect(() => {
    if (!editingId) return
    let cancelled = false
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true)
    void api.announcements.get(editingId)
      .then(item => {
        if (cancelled) return
        const listing = toListing(item)
        setForm({
          title: listing.title,
          rental_type: listing.rentalType,
          room_price: String(listing.price),
          total_rooms: String(listing.rooms),
          area: String(listing.area),
          move_in_date: listing.moveInDateIso,
          city: listing.city,
          street: listing.street,
          house_number: listing.houseNumber,
          district: listing.district,
          metro_station: listing.metro === 'метро не указано' ? '' : listing.metro,
          minutes_to_metro: listing.minutes != null ? String(listing.minutes) : '',
          description: listing.description,
        })
        setPhotos(listing.photos.filter(url => url !== LISTING_PLACEHOLDER))
        setPetsAllowed(listing.petsAllowed === true)
        setBaseRules(listing.rules)
      })
      .catch(error => { if (!cancelled) notify(errorText(error)) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [editingId, notify])

  const onFilesChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (files.length === 0) return
    const remaining = 10 - photos.length
    if (remaining <= 0) { notify('Можно загрузить не более 10 фотографий'); return }
    if (files.length > remaining) notify(`Можно добавить ещё ${remaining} фото — лишние не загружены`)
    const selected = files.slice(0, remaining)
    setUploading(true)
    try {
      for (const file of selected) {
        const result = await api.uploads.image(file)
        setPhotos(current => current.length < 10 ? [...current, result.url] : current)
      }
    } catch (error) { notify(errorText(error)) }
    finally { setUploading(false) }
  }
  const removePhoto = (index: number) => setPhotos(current => current.filter((_, photoIndex) => photoIndex !== index))

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const required = [form.title, form.room_price, form.total_rooms, form.area, form.move_in_date, form.city, form.street, form.house_number]
    if (required.some(value => !value.trim())) { notify('Заполните обязательные поля объявления'); return }
    if (Number(form.room_price) < 0) { notify(isApartment ? 'Стоимость квартиры не может быть отрицательной' : 'Стоимость комнаты не может быть отрицательной'); return }
    if (Number(form.total_rooms) < 0) { notify(isApartment ? 'Укажите количество комнат' : 'Укажите количество свободных комнат'); return }
    if (Number(form.area) < 1) { notify('Площадь квартиры должна быть больше нуля'); return }
    if (photos.length > 10) { notify('Можно загрузить не более 10 фотографий'); return }
    setBusy(true)
    try {
      const payload: AnnouncementPayload = {
        title: form.title.trim(),
        rental_type: form.rental_type,
        room_price: Number(form.room_price),
        total_rooms: Number(form.total_rooms),
        area: Number(form.area),
        move_in_date: form.move_in_date,
        description: form.description.trim() || null,
        address: {
          city: form.city,
          street: form.street.trim(),
          house_number: form.house_number.trim(),
          district: form.district.trim(),
          metro_station: metroOptions.length > 0 ? form.metro_station : '',
          ...(form.minutes_to_metro.trim() ? { minutes_to_metro: Number(form.minutes_to_metro) } : {}),
        },
        photos: photos.map((url, index) => ({ url, is_main: index === 0, position: index })),
        rules: {
          smoking_allowed: baseRules?.smoking_allowed ?? false,
          pets_allowed: petsAllowed,
          guests_allowed: baseRules?.guests_allowed ?? true,
          sleep_mode: baseRules?.sleep_mode ?? 'any',
          noise_level: baseRules?.noise_level ?? 'any',
        },
      }
      if (editingId) {
        await api.announcements.update(editingId, payload)
        notify('Объявление обновлено')
        await onPublished()
        go('my-listings')
      } else {
        await api.announcements.create(payload)
        notify('Объявление опубликовано')
        await onPublished()
        go('listings')
      }
    } catch (error) { notify(errorText(error)) }
    finally { setBusy(false) }
  }

  if (loading) return <EmptyState title="Загрузка" text="Загружаем объявление…" action="К моим объявлениям" onClick={() => go('my-listings')} />

  const priceLabel = isApartment ? 'Стоимость квартиры в месяц' : 'Стоимость комнаты в месяц'
  const roomsLabel = isApartment ? 'Количество комнат' : 'Количество свободных комнат'
  const titlePlaceholder = isApartment ? 'Например, светлая студия у метро' : 'Например, уютная комната в двушке'
  const roomsHint = isApartment ? 'Выберите «Студия», если в квартире нет отдельной комнаты.' : 'Укажите, сколько свободных комнат вы готовы сдать.'

  return <>
    <button className="back-link" onClick={() => go(editingId ? 'my-listings' : 'listings')}><Icon name="back" /> {editingId ? 'К моим объявлениям' : 'К объявлениям'}</button>
    <div className="page-heading"><div><h1>{editingId ? 'Редактировать объявление' : 'Расскажи о квартире'}</h1><p>{editingId ? 'Обновите характеристики и фотографии объявления.' : 'Заполни детали — и подходящий сосед сможет откликнуться.'}</p></div></div>
    <form className="publish-form" onSubmit={submit} noValidate>
      <section className="form-section">
        <h2>Основная информация</h2>
        <div className="form-grid">
          <label className="wide-field">Заголовок объявления<input required value={form.title} onChange={event => update('title', event.target.value)} placeholder={titlePlaceholder} /></label>
          <div className="wide-field rental-toggle" role="group" aria-label="Что вы сдаёте">
            <button type="button" className={form.rental_type === 'room' ? 'active' : ''} onClick={() => update('rental_type', 'room')}>Сдаю комнату</button>
            <button type="button" className={form.rental_type === 'apartment' ? 'active' : ''} onClick={() => update('rental_type', 'apartment')}>Сдаю квартиру</button>
          </div>
          <label>{priceLabel}<input required type="number" min={0} value={form.room_price} onChange={event => update('room_price', event.target.value)} placeholder={isApartment ? '45 000 ₽' : '25 000 ₽'} /></label>
          <label>Город<SearchableSelect value={form.city} options={CITIES} onChange={value => update('city', value)} placeholder="Начните вводить город" ariaLabel="Город" /></label>
          <label>Район<input value={form.district} onChange={event => update('district', event.target.value)} placeholder="Можно не указывать" /></label>
          <label>Метро{metroOptions.length > 0 ? <SearchableSelect value={form.metro_station} options={metroOptions} onChange={value => update('metro_station', value)} placeholder="Начните вводить станцию" ariaLabel="Станция метро" renderOption={option => <span className="metro-option"><MetroDots city={form.city} station={option} />{option}</span>} /> : <input value="" readOnly disabled placeholder={form.city ? 'В этом городе нет метро' : 'Сначала выберите город'} />}</label>
          <label>Минут до метро<input type="number" min={0} max={120} value={form.minutes_to_metro} disabled={metroOptions.length === 0} onChange={event => update('minutes_to_metro', event.target.value)} placeholder="Например, 7" /></label>
          <label>Улица<input required value={form.street} onChange={event => update('street', event.target.value)} placeholder="ул. Тульская" /></label>
          <label>Дом<input required value={form.house_number} onChange={event => update('house_number', event.target.value)} placeholder="15" /></label>
          <label>Дата заселения<input required type="date" value={form.move_in_date} onChange={event => update('move_in_date', event.target.value)} /></label>
          <label>{roomsLabel}<select required value={form.total_rooms} onChange={event => update('total_rooms', event.target.value)}><option value="">Выберите</option><option value="0">Студия</option>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1} {pluralizeCount(index + 1, isApartment ? 'комната' : 'свободная комната', isApartment ? 'комнаты' : 'свободные комнаты', isApartment ? 'комнат' : 'свободных комнат')}</option>)}</select><small className="field-hint">{roomsHint}</small></label>
          <label>Площадь квартиры, м²<input required type="number" min={1} value={form.area} onChange={event => update('area', event.target.value)} placeholder="54" /></label>
          <div className="wide-field pets-toggle-field">
            <div><b>Можно с животными</b><small className="field-hint">Разрешить проживание с питомцами.</small></div>
            <button type="button" role="switch" aria-checked={petsAllowed} aria-label="Можно с животными" className={`switch-toggle ${petsAllowed ? 'active' : ''}`} onClick={() => setPetsAllowed(value => !value)}><span /></button>
          </div>
          <label className="wide-field">Описание<textarea value={form.description} onChange={(event) => update('description', event.target.value)} placeholder="Расскажи о квартире, соседях и условиях проживания." /></label>
        </div>
      </section>
      <section className="form-section">
        <h2>Фотографии</h2>
        <p className="muted">Загрузите до 10 фотографий. Первая фотография будет главной в карточке объявления.</p>
        <div className="listing-photo-uploader">
          {photos.map((url, index) => <div className="photo-tile" key={`${url}-${index}`}>
            <img src={photoUrl(url, 320)} alt={`Фото ${index + 1}`} />
            {index === 0 && <span className="main-photo-badge">Главное</span>}
            <button type="button" className="photo-remove" onClick={() => removePhoto(index)} aria-label={`Удалить фото ${index + 1}`}>×</button>
          </div>)}
          {photos.length < 10 && <label className="photo-add-tile">
            <Icon name={uploading ? 'scan' : 'plus'} size={22} />
            <span>{uploading ? 'Загружаем…' : 'Добавить фото'}</span>
            <input type="file" accept="image/*" multiple onChange={onFilesChange} hidden disabled={uploading} />
          </label>}
        </div>
        <p className="muted photo-counter">{photos.length}/10</p>
      </section>
      <div className="form-actions"><button type="button" className="button button-outline" onClick={() => go(editingId ? 'my-listings' : 'listings')}>Отмена</button><button type="submit" className="button button-lime" disabled={busy || uploading}>{busy ? 'Сохраняем…' : editingId ? 'Сохранить изменения' : 'Опубликовать объявление'} <Icon name="arrow" /></button></div>
    </form>
  </>
}

type ProfileMenuKey = 'details' | 'questionnaire' | 'my-listings' | 'favorites' | 'matches' | 'notifications' | 'admin'

function ProfileMenu({ active, go, onLogout }: { active: ProfileMenuKey; go: (to: string) => void; onLogout: () => void }) {
  const { user } = useAuth()
  return <aside className="profile-menu content-card">
    <button className={active === 'details' ? 'selected' : ''} onClick={() => go('profile')}><Icon name="user" /> Личные данные</button>
    <button className={active === 'questionnaire' ? 'selected' : ''} onClick={() => go('questionnaire')}><Icon name="image" /> Моя анкета</button>
    <button className={active === 'my-listings' ? 'selected' : ''} onClick={() => go('my-listings')}><Icon name="home" /> Мои объявления</button>
    <button className={active === 'favorites' ? 'selected' : ''} onClick={() => go('favorites')}><Icon name="heart" /> Избранное</button>
    <button className={active === 'matches' ? 'selected' : ''} onClick={() => go('matches')}><Icon name="heart" /> Совпадения</button>
    <button className={active === 'notifications' ? 'selected' : ''} onClick={() => go('notifications')}><Icon name="bell" /> Уведомления</button>
    {user?.role === 'admin' && <button className={active === 'admin' ? 'selected' : ''} onClick={() => go('admin')}><Icon name="shield" /> Админ-панель</button>}
    <button onClick={onLogout}><Icon name="close" /> Выйти из аккаунта</button>
  </aside>
}

function MyProfile({ go, onLogout }: { go: (to: string) => void; onLogout: () => void }) {
  const { user, profile } = useAuth()
  const displayName = profile?.first_name || user?.email || 'Пользователь'
  const roleLabel = user?.role === 'admin' ? 'Администратор' : 'Пользователь'
  const genderLabel = profile?.gender === 'male' ? 'Мужской' : profile?.gender === 'female' ? 'Женский' : '—'
  const filledFields = [profile?.first_name, profile?.age, profile?.city, profile?.district, profile?.bio, profile?.photo_url, profile?.hobbies, profile?.bad_habits, profile?.preferences].filter(Boolean).length
  const completeness = profile ? Math.round((filledFields / 9) * 100) : 0
  return <><div className="page-heading"><div><span className="eyebrow">Личный кабинет</span><h1>Мой профиль</h1><p>Здесь собраны данные аккаунта. Редактирование доступно только в разделе «Моя анкета».</p></div><button className="button button-lime" onClick={() => go('questionnaire')}>Редактировать анкету</button></div><div className="my-profile-layout"><ProfileMenu active="details" go={go} onLogout={onLogout} /><section className="content-card profile-details"><div className="profile-cover"><img src={profilePhoto(profile)} alt={displayName} /><div><h2>{displayName}</h2><p><Icon name="pin" size={16} /> {profile ? `${profile.city} · ${profile.district}` : 'Анкета пока не заполнена'}</p></div><span className="status-pill">Анкета заполнена на {completeness}%</span></div><div className="profile-field-list"><div className="profile-field"><span>Имя</span><b>{profile?.first_name || '—'}</b></div><div className="profile-field"><span>Возраст</span><b>{profile?.age ?? '—'}</b></div><div className="profile-field"><span>Пол</span><b>{genderLabel}</b></div><div className="profile-field"><span>Электронная почта</span><b>{user?.email ?? '—'}</b></div><div className="profile-field"><span>Город</span><b>{profile?.city || '—'}</b></div><div className="profile-field"><span>Район</span><b>{profile?.district || '—'}</b></div><div className="profile-field"><span>Метро</span><b>{profile?.metro_station ? <><MetroDots city={profile.city} station={profile.metro_station} /> {profile.metro_station}</> : 'не указано'}</b></div></div><div className="profile-stat-row"><div><b>{profile ? '✓' : '—'}</b><span>Анкета</span></div><div><b>{roleLabel}</b><span>Роль</span></div><div><b>{completeness}%</b><span>Заполненность</span></div></div><div className="profile-readonly-note"><span>Личные данные доступны только для просмотра. Изменить имя, город, метро и остальные сведения можно в разделе «Моя анкета».</span><button className="button button-lime" onClick={() => go('questionnaire')}>Перейти в анкету</button></div></section></div></>
}

function Favorites({ people, homes, go, onOpen, onOpenListing, onUnlike, onFavorite }: { people: Person[]; homes: Listing[]; go: (to: string) => void; onOpen: (person: Person) => void; onOpenListing: (home: Listing) => void; onUnlike: (id: string) => void; onFavorite: (home: Listing) => void }) {
  return <><button className="back-link" onClick={() => go('profile')}><Icon name="back" size={18} /> Назад в личный кабинет</button><div className="page-heading"><div><span className="eyebrow">Личный кабинет</span><h1>Избранное</h1><p>Анкеты людей и объявления о комнатах, которые вы сохранили.</p></div></div><div className="favorites-layout"><section className="favorites-section"><h2>Анкеты</h2>{people.length === 0 ? <div className="favorites-empty">Вы пока не добавили в избранное ни одной анкеты. <button className="text-button" onClick={() => go('browse')}>Перейти к поиску</button></div> : <div className="people-grid">{people.map(person => <PersonCard key={person.id} person={person} liked onLike={() => onUnlike(person.id)} onOpen={() => onOpen(person)} />)}</div>}</section><section className="favorites-section"><h2>Объявления и комнаты</h2>{homes.length === 0 ? <div className="favorites-empty">Сохранённых объявлений пока нет. <button className="text-button" onClick={() => go('listings')}>Смотреть объявления</button></div> : <div className="listing-grid">{homes.map(home => <ListingCard key={home.id} home={home} isFavorite onFavorite={() => onFavorite(home)} onOpen={() => onOpenListing(home)} showApply={false} />)}</div>}</section></div></>
}

const COMPLAINT_STATUS_LABELS: Record<Complaint['status'], string> = {
  open: 'Открыта',
  resolved: 'Решена',
  rejected: 'Отклонена',
}

function AdminPanel({ go, notify, onLogout }: { go: (to: string) => void; notify: (text: string) => void; onLogout: () => void }) {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [tab, setTab] = useState<'users' | 'complaints' | 'announcements'>('users')
  const [users, setUsers] = useState<AuthUser[]>([])
  const [complaints, setComplaints] = useState<Complaint[]>([])
  const [announcements, setAnnouncements] = useState<Listing[]>([])
  const [loading, setLoading] = useState(true)
  const [userQuery, setUserQuery] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Listing | null>(null)
  const [deleting, setDeleting] = useState(false)

  const loadAdmin = useCallback(async () => {
    const [usersResult, complaintsResult, announcementsResult] = await Promise.allSettled([
      api.admin.users(),
      api.admin.complaints(),
      api.admin.announcements(),
    ])
    if (usersResult.status === 'fulfilled') setUsers(usersResult.value)
    if (complaintsResult.status === 'fulfilled') setComplaints(complaintsResult.value)
    if (announcementsResult.status === 'fulfilled') setAnnouncements(announcementsResult.value.map(toListing))
    const failed = [usersResult, complaintsResult, announcementsResult].find(result => result.status === 'rejected')
    if (failed && failed.status === 'rejected') notify(errorText(failed.reason))
    setLoading(false)
  }, [notify])

  useEffect(() => {
    if (!isAdmin) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAdmin()
  }, [isAdmin, loadAdmin])

  const usersById = useMemo(() => new Map(users.map(item => [item.id, item])), [users])
  const filteredUsers = useMemo(() => {
    const query = userQuery.trim().toLowerCase()
    return users.filter(item => !query || item.email.toLowerCase().includes(query))
  }, [users, userQuery])

  if (!isAdmin) return <>
    <button className="back-link" onClick={() => go('profile')}><Icon name="back" size={18} /> В личный кабинет</button>
    <EmptyState title="Доступ запрещён" text="Раздел доступен только администраторам." action="В личный кабинет" onClick={() => go('profile')} />
  </>

  const toggleUserBlock = async (target: AuthUser) => {
    setBusyId(target.id)
    try {
      const updated = target.is_blocked ? await api.admin.unblockUser(target.id) : await api.admin.blockUser(target.id)
      setUsers(current => current.map(item => item.id === target.id ? updated : item))
      notify(updated.is_blocked ? 'Пользователь заблокирован' : 'Пользователь разблокирован')
    } catch (error) { notify(errorText(error)) }
    finally { setBusyId(null) }
  }

  const updateComplaint = async (item: Complaint, status: Complaint['status']) => {
    setBusyId(item.id)
    try {
      const updated = await api.admin.updateComplaint(item.id, status)
      setComplaints(current => current.map(entry => entry.id === item.id ? updated : entry))
      notify('Статус жалобы обновлён')
    } catch (error) { notify(errorText(error)) }
    finally { setBusyId(null) }
  }

  const confirmDeleteAnnouncement = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.admin.deleteAnnouncement(deleteTarget.id)
      setAnnouncements(current => current.filter(item => item.id !== deleteTarget.id))
      notify('Объявление удалено')
      setDeleteTarget(null)
    } catch (error) { notify(errorText(error)) }
    finally { setDeleting(false) }
  }

  const blockedCount = users.filter(item => item.is_blocked).length
  const openComplaints = complaints.filter(item => item.status === 'open').length

  return <>
    <div className="page-heading">
      <div><span className="eyebrow">Личный кабинет</span><h1>Админ-панель</h1><p>Управление пользователями, жалобами и объявлениями.</p></div>
    </div>
    <div className="my-profile-layout">
      <ProfileMenu active="admin" go={go} onLogout={onLogout} />
      <section className="admin-content">
        <div className="admin-stats">
          <div><b>{users.length}</b><span>Пользователей</span></div>
          <div><b>{blockedCount}</b><span>Заблокировано</span></div>
          <div><b>{openComplaints}</b><span>Открытых жалоб</span></div>
          <div><b>{announcements.length}</b><span>Объявлений</span></div>
        </div>
        <div className="admin-tabs" role="tablist" aria-label="Разделы админ-панели">
          <button role="tab" aria-selected={tab === 'users'} className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>Пользователи <span>{users.length}</span></button>
          <button role="tab" aria-selected={tab === 'complaints'} className={tab === 'complaints' ? 'active' : ''} onClick={() => setTab('complaints')}>Жалобы <span>{complaints.length}</span></button>
          <button role="tab" aria-selected={tab === 'announcements'} className={tab === 'announcements' ? 'active' : ''} onClick={() => setTab('announcements')}>Объявления <span>{announcements.length}</span></button>
        </div>

        {loading ? <div className="content-card admin-section"><p className="muted">Загружаем данные…</p></div> : <>
          {tab === 'users' && <div className="content-card admin-section">
            <div className="admin-toolbar">
              <h2>Пользователи</h2>
              <label className="listing-search"><Icon name="search" size={17} /><input value={userQuery} onChange={event => setUserQuery(event.target.value)} placeholder="Поиск по email" /></label>
            </div>
            {filteredUsers.length === 0 ? <p className="muted">Пользователи не найдены.</p> : <div className="admin-table-wrap"><table className="admin-table">
              <thead><tr><th>Email</th><th>Роль</th><th>Статус</th><th>Регистрация</th><th>Последний вход</th><th>Действия</th></tr></thead>
              <tbody>{filteredUsers.map(item => <tr key={item.id}>
                <td><b>{item.email}</b>{item.id === user?.id && <span className="admin-you">это вы</span>}</td>
                <td><span className={`admin-badge role-${item.role}`}>{item.role === 'admin' ? 'Администратор' : 'Пользователь'}</span></td>
                <td><span className={`admin-badge ${item.is_blocked ? 'blocked' : 'active'}`}>{item.is_blocked ? 'Заблокирован' : 'Активен'}</span></td>
                <td>{formatPublishedDate(item.registered_at)}</td>
                <td>{item.last_login ? formatPublishedDate(item.last_login) : '—'}</td>
                <td><button className={`button small ${item.is_blocked ? 'button-lime' : 'button-danger'}`} disabled={item.id === user?.id || busyId === item.id} onClick={() => void toggleUserBlock(item)}>{item.is_blocked ? 'Разблокировать' : 'Заблокировать'}</button></td>
              </tr>)}</tbody>
            </table></div>}
          </div>}

          {tab === 'complaints' && <div className="content-card admin-section">
            <div className="admin-toolbar"><h2>Жалобы</h2></div>
            {complaints.length === 0 ? <p className="muted">Жалоб пока нет.</p> : <div className="admin-complaints">{complaints.map(item => <article className="admin-complaint-card" key={item.id}>
              <div className="admin-complaint-head">
                <span className={`admin-badge status-${item.status}`}>{COMPLAINT_STATUS_LABELS[item.status]}</span>
                <time>{formatPublishedDate(item.created_at)}</time>
              </div>
              <p className="admin-complaint-reason">{item.reason}</p>
              <p className="admin-complaint-users">От: {usersById.get(item.complainant_id)?.email ?? item.complainant_id} → На: {usersById.get(item.target_user_id)?.email ?? item.target_user_id}</p>
              <div className="admin-actions">
                <button className="button button-lime small" disabled={item.status === 'resolved' || busyId === item.id} onClick={() => void updateComplaint(item, 'resolved')}>Решена</button>
                <button className="button button-danger small" disabled={item.status === 'rejected' || busyId === item.id} onClick={() => void updateComplaint(item, 'rejected')}>Отклонить</button>
                <button className="button button-outline small" disabled={item.status === 'open' || busyId === item.id} onClick={() => void updateComplaint(item, 'open')}>Открыть снова</button>
              </div>
            </article>)}</div>}
          </div>}

          {tab === 'announcements' && <div className="content-card admin-section">
            <div className="admin-toolbar"><h2>Объявления</h2></div>
            {announcements.length === 0 ? <p className="muted">Объявлений пока нет.</p> : <div className="admin-announcements-grid">{announcements.map(home => <article className="admin-announcement-card" key={home.id}>
              <img src={photoUrl(home.image, 420)} alt={home.title} />
              <div className="admin-announcement-body">
                <div className="admin-announcement-head"><h3>{home.title}</h3>{home.hidden && <span className="admin-badge blocked">Скрыто</span>}</div>
                <p>{home.city}{home.district ? `, ${home.district}` : ''} · {home.rentalType === 'apartment' ? 'Квартира' : 'Комната'}</p>
                <p>{home.price.toLocaleString('ru-RU')} ₽ / мес · {roomsSummary(home)}</p>
                <p>Владелец: {usersById.get(home.userId)?.email ?? home.userId}</p>
                <time>{formatPublishedDate(home.createdAt)}</time>
                <div className="admin-actions">
                  <button className="button button-outline small" onClick={() => go(`listing/${home.id}`)}>Открыть</button>
                  <button className="button button-danger small" onClick={() => setDeleteTarget(home)}>Удалить</button>
                </div>
              </div>
            </article>)}</div>}
          </div>}
        </>}
      </section>
    </div>
    {deleteTarget && <div className="confirm-overlay" onClick={() => { if (!deleting) setDeleteTarget(null) }}>
      <section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="admin-delete-title" onClick={event => event.stopPropagation()}>
        <h2 id="admin-delete-title">Удалить объявление?</h2>
        <p>Объявление «{deleteTarget.title}» и все его фотографии будут удалены без возможности восстановления.</p>
        <div className="form-actions">
          <button className="button button-outline" type="button" disabled={deleting} onClick={() => setDeleteTarget(null)}>Отмена</button>
          <button className="button button-danger" type="button" disabled={deleting} onClick={() => void confirmDeleteAnnouncement()}>{deleting ? 'Удаляем…' : 'Удалить'}</button>
        </div>
      </section>
    </div>}
  </>
}

function Matches({ people, selfImage, profile, homes, go, onOpen, onOpenListing }: { people: Person[]; selfImage: string; profile: Profile | null; homes: Listing[]; go: (to: string) => void; onOpen: (person: Person) => void; onOpenListing: (home: Listing) => void }) {
  const budget = profile?.preferences?.budget_max ?? 0
  const nearby = profile ? homes.filter(home => (!profile.city || home.city === profile.city) && (!budget || home.price <= budget)).slice(0, 4) : []
  return <><div className="page-heading"><div><span className="eyebrow">Взаимный интерес</span><h1>Ваши совпадения</h1><p>Когда вы нравитесь друг другу — можно начинать общаться.</p></div></div>{people.length === 0 && <p className="muted">Совпадений пока нет — отметьте подходящие анкеты в поиске.</p>}<div className="match-grid">{people.slice(0, 12).map((person, index) => <article className="match-card" key={person.id}><div className="match-images"><img src={photoUrl(person.image, 500)} alt={person.name} /><span>♡</span><img src={selfImage} alt="Вы" /></div><div className="match-card-info"><span className="eyebrow">Совпадение {person.match}%</span><h3>{person.name}, {person.age}</h3><p>{person.district} · до {person.budget.toLocaleString('ru-RU')} ₽ / мес.</p><div className="card-actions"><button className="button button-outline" onClick={() => onOpen(person)}>Анкета</button><button className="button button-lime" onClick={() => go('messages')}><Icon name="message" /> Написать</button></div></div>{index === 0 && <span className="new-badge">Новое</span>}</article>)}</div>
    {nearby.length > 0 && <section className="matches-homes"><div className="page-heading"><div><span className="eyebrow">Жильё рядом</span><h2>Свободные комнаты в вашем городе</h2><p>Подборка объявлений от участников сообщества.</p></div><button className="button button-outline" onClick={() => go('browse/map')}>Показать на карте <Icon name="arrow" /></button></div><div className="listing-grid">{nearby.map(home => <ListingCard key={home.id} home={home} isFavorite={false} onFavorite={() => undefined} onOpen={() => onOpenListing(home)} showFavorite={false} showApply={false} />)}</div></section>}
  </>
}


function Notifications({ items, onOpen, onReadAll }: { items: NotificationView[]; onOpen: (item: NotificationView) => void; onReadAll: () => void }) { return <><div className="page-heading"><div><span className="eyebrow">Всё важное — здесь</span><h1>Уведомления</h1><p>Новости о совпадениях, сообщениях и откликах на объявления.</p></div><button className="text-button" onClick={onReadAll}>Отметить всё прочитанным</button></div><section className="notification-list">{items.length === 0 ? <p className="notification-empty">Новых уведомлений нет.</p> : items.map(item => <button className="notification-item" key={item.id} onClick={() => onOpen(item)}><span className="notification-icon"><Icon name={item.icon} /></span><span><b>{item.title}</b><small>{item.body}</small><time>{item.time}</time></span><i /></button>)}</section></> }

function Review({ person, go, notify }: { person: Person | null; go: (to: string) => void; notify: (text: string) => void }) {
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!person) { notify('Сначала откройте анкету пользователя'); return }
    if (!confirmed) { notify('Подтвердите, что отзыв основан на личном опыте'); return }
    setBusy(true)
    try { await api.reviews.create(person.id, rating, comment); notify('Спасибо! Отзыв отправлен'); go('profile') }
    catch (error) { notify(errorText(error)) }
    finally { setBusy(false) }
  }
  if (!person) return <><button className="back-link" onClick={() => go('messages')}><Icon name="back" /> К сообщениям</button><EmptyState title="Некого оценивать" text="Откройте диалог с пользователем и нажмите «Оставить отзыв»." action="К сообщениям" onClick={() => go('messages')} /></>
  return <><button className="back-link" onClick={() => go('messages')}><Icon name="back" /> К сообщениям</button><div className="review-wrap"><div className="review-person"><img src={person.image} alt={person.name} /><div><span className="eyebrow">Поделись впечатлением</span><h1>Оставить отзыв</h1><p>Твой отзыв поможет другим найти хорошего соседа.</p></div></div><form className="form-section review-form" onSubmit={submit} noValidate><h2>Как прошло общение с {person?.name ?? 'пользователем'}?</h2><div className="rating-stars" aria-label={`Оценка ${rating} из 5`}>{[1, 2, 3, 4, 5].map(value => <button type="button" key={value} aria-label={`${value} звёзд`} onClick={() => setRating(value)} className={value <= rating ? 'star-active' : ''}>★</button>)}</div><label>Расскажи подробнее<textarea value={comment} onChange={event => setComment(event.target.value)} placeholder="Что тебе понравилось? Как прошло знакомство?" /></label><label className="check-label"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />Я подтверждаю, что отзыв основан на личном опыте</label><div className="form-actions"><button className="button button-outline" type="button" onClick={() => go('profile')}>Отмена</button><button className="button button-lime" type="submit" disabled={busy}>{busy ? 'Отправляем…' : 'Опубликовать отзыв'}</button></div></form></div></>
}
function EmptyState({ title, text, action, onClick }: { title: string; text: string; action: string; onClick: () => void }) { return <div className="empty-state"><span>⌕</span><h2>{title}</h2><p>{text}</p><button className="button button-lime" onClick={onClick}>{action}</button></div> }

export default App
