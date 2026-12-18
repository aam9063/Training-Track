import useMapbox from '../../../hooks/useMapbox'

export interface ActivityMapProps {
  polyline: string
  title: string
}

/**
 * Route map of the activity (Mapbox GL, same polyline decoding as the legacy map).
 * Rendered inside the mint route card only when the activity carries a polyline.
 */
export default function ActivityMap({ polyline, title }: ActivityMapProps) {
  const { mapContainerRef } = useMapbox(polyline, false)
  return <div ref={mapContainerRef} role="region" aria-label={title} className="h-64 w-full lg:h-96" />
}
