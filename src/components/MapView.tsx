import { useEffect, useMemo, useRef, useState } from 'react'

import { mediaUrl } from '../lib/api'
import type { Listing, Person } from '../lib/adapters'
import { getApproxPoint, type MapPoint } from '../lib/geo'

type LatLng = MapPoint

interface LeafletMarker {
  addTo(layer: LeafletLayerGroup): LeafletMarker
  bindPopup(content: HTMLElement): LeafletMarker
}

interface LeafletLayerGroup {
  clearLayers(): void
  addLayer(layer: LeafletMarker): void
}

interface LeafletMap {
  remove(): void
  fitBounds(bounds: unknown, options?: Record<string, unknown>): void
}

interface LeafletNamespace {
  map(element: HTMLElement, options?: Record<string, unknown>): LeafletMap
  tileLayer(url: string, options?: Record<string, unknown>): { addTo(map: LeafletMap): void }
  layerGroup(): LeafletLayerGroup & { addTo(map: LeafletMap): LeafletLayerGroup }
  marker(point: LatLng, options?: Record<string, unknown>): LeafletMarker
  divIcon(options: Record<string, unknown>): unknown
  latLngBounds(points: LatLng[]): unknown
}

function getLeaflet(): LeafletNamespace | null {
  return (window as unknown as { L?: LeafletNamespace }).L ?? null
}

interface MapGroup {
  point: LatLng
  people: Person[]
  homes: Listing[]
}

export function MapView({
  people,
  homes,
  liked,
  onLike,
  onOpenPerson,
  onOpenListing,
}: {
  people: Person[]
  homes: Listing[]
  liked: string[]
  onLike: (id: string) => void
  onOpenPerson: (person: Person) => void
  onOpenListing: (home: Listing) => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<LeafletMap | null>(null)
  const layerRef = useRef<LeafletLayerGroup | null>(null)
  const callbacksRef = useRef({ onLike, onOpenPerson, onOpenListing })
  useEffect(() => {
    callbacksRef.current = { onLike, onOpenPerson, onOpenListing }
  }, [onLike, onOpenPerson, onOpenListing])
  const [showPeople, setShowPeople] = useState(true)
  const [showHomes, setShowHomes] = useState(true)

  const groups = useMemo(() => {
    const map = new Map<string, MapGroup>()
    const add = (point: LatLng, kind: 'person' | 'home', item: Person | Listing) => {
      const key = `${point[0].toFixed(3)},${point[1].toFixed(3)}`
      let group = map.get(key)
      if (!group) {
        group = { point, people: [], homes: [] }
        map.set(key, group)
      }
      if (kind === 'person') group.people.push(item as Person)
      else group.homes.push(item as Listing)
    }
    if (showPeople) {
      for (const person of people) {
        const point = getApproxPoint(person.city, person.metro)
        if (point) add(point, 'person', person)
      }
    }
    if (showHomes) {
      for (const home of homes) {
        const point = getApproxPoint(home.city, home.metro)
        if (point) add(point, 'home', home)
      }
    }
    return Array.from(map.values())
  }, [people, homes, showPeople, showHomes])

  useEffect(() => {
    const L = getLeaflet()
    if (!L || !containerRef.current) return
    const map = L.map(containerRef.current, { center: [55.7558, 37.6173], zoom: 9, scrollWheelZoom: true })
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)
    const layer = L.layerGroup().addTo(map)
    mapRef.current = map
    layerRef.current = layer
    return () => {
      map.remove()
      mapRef.current = null
      layerRef.current = null
    }
  }, [])

  useEffect(() => {
    const L = getLeaflet()
    const map = mapRef.current
    const layer = layerRef.current
    if (!L || !map || !layer) return
    layer.clearLayers()
    if (groups.length === 0) return

    for (const group of groups) {
      const total = group.people.length + group.homes.length
      const kind = group.people.length > 0 && group.homes.length > 0 ? 'mixed' : group.people.length > 0 ? 'person' : 'home'
      const icon = L.divIcon({
        className: 'map-pin-wrap',
        html: `<div class="map-pin map-pin-${kind}">${total}</div>`,
        iconSize: [38, 38],
        iconAnchor: [19, 19],
        popupAnchor: [0, -20],
      })
      const popup = document.createElement('div')
      popup.className = 'map-popup'

      if (group.people.length > 0) {
        const heading = document.createElement('b')
        heading.textContent = group.people.length === 1 ? 'Анкета' : `Анкеты: ${group.people.length}`
        popup.appendChild(heading)
        for (const person of group.people) {
          const row = document.createElement('div')
          row.className = 'map-popup-row'
          const name = document.createElement('span')
          name.textContent = `${person.name}, ${person.age} · до ${person.budget.toLocaleString('ru-RU')} ₽`
          row.appendChild(name)
          const openButton = document.createElement('button')
          openButton.type = 'button'
          openButton.textContent = 'Открыть'
          openButton.addEventListener('click', () => callbacksRef.current.onOpenPerson(person))
          row.appendChild(openButton)
          const likeButton = document.createElement('button')
          likeButton.type = 'button'
          likeButton.className = liked.includes(person.id) ? 'liked' : ''
          likeButton.textContent = liked.includes(person.id) ? '♥' : '♡'
          likeButton.addEventListener('click', () => callbacksRef.current.onLike(person.id))
          row.appendChild(likeButton)
          popup.appendChild(row)
        }
      }
      if (group.homes.length > 0) {
        const heading = document.createElement('b')
        heading.textContent = group.homes.length === 1 ? 'Объявление' : `Объявления: ${group.homes.length}`
        popup.appendChild(heading)
        for (const home of group.homes) {
          const row = document.createElement('div')
          row.className = 'map-popup-row map-popup-home'
          const info = document.createElement('span')
          info.textContent = `${home.title} · ${home.price.toLocaleString('ru-RU')} ₽`
          row.appendChild(info)
          if (home.image && !home.image.endsWith('listing-placeholder.svg')) {
            const thumb = document.createElement('img')
            thumb.src = mediaUrl(home.image)
            thumb.alt = ''
            thumb.className = 'map-popup-thumb'
            row.appendChild(thumb)
          }
          const openButton = document.createElement('button')
          openButton.type = 'button'
          openButton.textContent = 'Открыть'
          openButton.addEventListener('click', () => callbacksRef.current.onOpenListing(home))
          row.appendChild(openButton)
          popup.appendChild(row)
        }
      }

      L.marker(group.point, { icon }).addTo(layer).bindPopup(popup)
    }
    map.fitBounds(L.latLngBounds(groups.map(group => group.point)), { padding: [45, 45], maxZoom: 13 })
  }, [groups, liked])

  return (
    <div className="map-view">
      <div className="map-toolbar">
        <button type="button" className={showPeople ? 'active' : ''} onClick={() => setShowPeople(value => !value)}>
          Люди ({people.length})
        </button>
        <button type="button" className={showHomes ? 'active' : ''} onClick={() => setShowHomes(value => !value)}>
          Комнаты ({homes.length})
        </button>
      </div>
      <div className="map-canvas" ref={containerRef} />
      {groups.length === 0 && <p className="map-empty">Нет подходящих точек на карте. Попробуйте изменить фильтры или выбрать другой город.</p>}
      <p className="map-note">На карте показано приблизительное расположение: станция метро или центр города.</p>
    </div>
  )
}
