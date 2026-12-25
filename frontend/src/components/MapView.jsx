import { MapContainer, Marker, TileLayer, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const markerIcon = L.divIcon({
  className: 'incident-marker',
  html: '<span></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
})

function FitIncidents({ incidents }) {
  const map = useMap()
  const located = incidents.filter((incident) => incident.latitude != null && incident.longitude != null)
  if (located.length === 1) map.setView([located[0].latitude, located[0].longitude], 13)
  if (located.length > 1) map.fitBounds(located.map((incident) => [incident.latitude, incident.longitude]), { padding: [38, 38] })
  return null
}

export default function MapView({ incidents, onSelect }) {
  const located = incidents.filter((incident) => incident.latitude != null && incident.longitude != null)
  const center = located.length ? [located[0].latitude, located[0].longitude] : [24.8607, 67.0011]
  return (
    <div className="map-frame">
      <MapContainer center={center} zoom={located.length ? 11 : 4} scrollWheelZoom className="incident-map">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitIncidents incidents={incidents} />
        {located.map((incident) => (
          <Marker
            key={incident.id}
            position={[incident.latitude, incident.longitude]}
            icon={markerIcon}
            eventHandlers={{ click: () => onSelect(incident) }}
          />
        ))}
      </MapContainer>
      {located.length === 0 && <span className="map-note">Incidents will appear here when a location is shared.</span>}
    </div>
  )
}
