import { getMetroLines } from '../lib/locations'

/** Цветные точки линий метро для станции. */
export function MetroDots({
  city,
  station,
  size = 8,
}: {
  city: string
  station: string
  size?: number
}) {
  const lines = getMetroLines(city, station)
  if (lines.length === 0) return null
  return (
    <span className="metro-dots" aria-label={`Линии метро: ${lines.map(line => line.name).join(', ')}`}>
      {lines.map(line => (
        <span
          key={line.id}
          className="metro-dot"
          style={{ width: size, height: size, background: line.color }}
          title={line.name}
        />
      ))}
    </span>
  )
}
