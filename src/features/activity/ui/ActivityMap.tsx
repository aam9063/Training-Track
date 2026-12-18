import useMapbox from '../../../hooks/useMapbox'

export interface ActivityMapProps {
  polyline: string
  title: string
}

/**
 * Route map of the activity (Mapbox GL, same polyline decoding as the legacy map).
 * Rendered only when the activity carries a polyline.
 */
export default function ActivityMap({ polyline, title }: ActivityMapProps) {
  const { mapContainerRef } = useMapbox(polyline, false)
  return (
    <section aria-label={title} className="overflow-hidden rounded-panel bg-paper shadow-scene">
      <div ref={mapContainerRef} className="h-56 w-full md:h-72" />
    </section>
  )
}
