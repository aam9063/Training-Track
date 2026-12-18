// Route geometry for the map card fallback: decodes a Google encoded polyline (precision 5, the
// format Strava and intervals.icu use) and projects it into an SVG box keeping its aspect ratio.

export function decodePolyline(encoded: string): Array<[number, number]> {
  const coordinates: Array<[number, number]> = []
  let index = 0
  let lat = 0
  let lng = 0
  const next = (): number | null => {
    let result = 0
    let shift = 0
    let byte: number
    do {
      if (index >= encoded.length) return null
      byte = encoded.charCodeAt(index++) - 63
      result |= (byte & 0x1f) << shift
      shift += 5
    } while (byte >= 0x20)
    return result & 1 ? ~(result >> 1) : result >> 1
  }
  while (index < encoded.length) {
    const dLat = next()
    const dLng = next()
    if (dLat === null || dLng === null) break
    lat += dLat
    lng += dLng
    coordinates.push([lat / 1e5, lng / 1e5])
  }
  return coordinates
}

/** SVG path `d` of the route fitted into `width`×`height` with `pad` px of margin, plus its endpoints. */
export function routePath(
  coordinates: ReadonlyArray<readonly [number, number]>,
  width: number,
  height: number,
  pad = 24,
): { d: string; start: [number, number]; end: [number, number] } | null {
  if (coordinates.length < 2) return null
  const midLat = coordinates.reduce((sum, [lat]) => sum + lat, 0) / coordinates.length
  const k = Math.cos((midLat * Math.PI) / 180)
  const xs = coordinates.map(([, lng]) => lng * k)
  const ys = coordinates.map(([lat]) => lat)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const scale = Math.min((width - 2 * pad) / (maxX - minX || 1e-9), (height - 2 * pad) / (maxY - minY || 1e-9))
  const offsetX = (width - (maxX - minX) * scale) / 2
  const offsetY = (height - (maxY - minY) * scale) / 2
  const project = (i: number): [number, number] => [
    offsetX + ((xs[i] ?? minX) - minX) * scale,
    height - (offsetY + ((ys[i] ?? minY) - minY) * scale),
  ]
  const points = coordinates.map((_, i) => project(i))
  const d = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const start = points[0] ?? [0, 0]
  const end = points[points.length - 1] ?? [0, 0]
  return { d, start, end }
}
