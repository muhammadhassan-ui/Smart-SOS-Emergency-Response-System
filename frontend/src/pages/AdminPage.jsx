import { useCallback, useEffect, useState } from 'react'
import { Activity, AlertTriangle, ArrowUpRight, BellRing, Check, ChevronDown, CircleDot, Filter, LayoutDashboard, LogOut, MapPin, MapPinned, RefreshCw, ShieldCheck, Siren, Users } from 'lucide-react'
import Brand from '../components/Brand'
import MapView from '../components/MapView'
import api, { getErrorMessage } from '../services/api'

const categoryName = {
  PERSONAL_SAFETY: 'Personal safety',
  MEDICAL_EMERGENCY: 'Medical emergency',
  ROAD_ACCIDENT: 'Road accident',
  FIRE_EMERGENCY: 'Fire emergency',
  OTHER: 'Other',
}
const timeLabel = (value) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

function Pill({ value }) { return <span className={`status-pill status-${value.toLowerCase()}`}><i />{value.toLowerCase()}</span> }

export default function AdminPage({ user, onLogout }) {
  const [incidents, setIncidents] = useState([])
  const [overview, setOverview] = useState({ active_count: 0, acknowledged_count: 0, resolved_count: 0, cancelled_count: 0 })
  const [filter, setFilter] = useState('ALL')
  const [selected, setSelected] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const params = filter === 'ALL' ? {} : { status_filter: filter }
      const [overviewResponse, incidentResponse] = await Promise.all([
        api.get('/admin/overview'),
        api.get('/admin/incidents', { params }),
      ])
      setOverview(overviewResponse.data)
      setIncidents(incidentResponse.data)
      setError('')
      setSelected((current) => current ? incidentResponse.data.find((item) => item.id === current.id) || current : null)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }, [filter])

  // oxlint-disable-next-line react/set-state-in-effect -- state changes happen after API requests settle.
  useEffect(() => { refresh() }, [refresh])

  async function updateIncident(incident, status) {
    setBusyId(incident.id)
    try {
      await api.patch(`/admin/incidents/${incident.id}/status`, { status })
      await refresh()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setBusyId(null)
    }
  }

  const activeCount = overview.active_count + overview.acknowledged_count
  const locatedCount = incidents.filter((item) => item.latitude != null).length
  const selectedIsOpen = selected && ['ACTIVE', 'ACKNOWLEDGED'].includes(selected.status)

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <Brand />
        <span className="sidebar-label">WORKSPACE</span>
        <a href="#overview" className="sidebar-link active"><LayoutDashboard size={17} /> Overview</a>
        <a href="#incident-queue" className="sidebar-link"><BellRing size={17} /> Incident queue <span className="sidebar-count">{activeCount}</span></a>
        <a href="#operations-map" className="sidebar-link"><MapPinned size={17} /> Response map</a>
        <div className="sidebar-bottom"><div className="admin-user"><span className="admin-avatar">{user.name.slice(0, 1).toUpperCase()}</span><div><strong>{user.name}</strong><small>OPERATIONS ADMIN</small></div></div><button className="sidebar-logout" onClick={onLogout}><LogOut size={17} /> Sign out</button><div className="sidebar-disclaimer"><ShieldCheck size={14} /> Internal coordination only.<br />No emergency services are contacted.</div></div>
      </aside>
      <main className="admin-main">
        <header className="admin-topbar"><div><span className="eyebrow">MEHFOOZ OPERATIONS</span><h1>Emergency overview</h1></div><div className="admin-topbar-right"><span className="system-live"><i /> SYSTEM ONLINE</span><button className="button button-outline refresh-button" onClick={() => { setLoading(true); refresh() }}><RefreshCw size={15} /> Refresh</button></div></header>
        {error && <div className="page-alert"><AlertTriangle size={17} /> {error} <button onClick={refresh}>Try again</button></div>}
        <div id="overview" className="admin-content">
          <section className="admin-stat-grid">
            <div className="admin-stat stat-critical"><span className="stat-icon"><Siren size={18} /></span><span className="stat-label">OPEN INCIDENTS</span><strong>{overview.active_count}</strong><small><span className="stat-live-dot" /> Active alerts awaiting response</small></div>
            <div className="admin-stat"><span className="stat-icon stat-icon-blue"><Activity size={18} /></span><span className="stat-label">ACKNOWLEDGED</span><strong>{overview.acknowledged_count}</strong><small>Being followed up by the team</small></div>
            <div className="admin-stat"><span className="stat-icon stat-icon-green"><Check size={18} /></span><span className="stat-label">RESOLVED</span><strong>{overview.resolved_count}</strong><small>Alerts marked resolved</small></div>
            <div className="admin-stat"><span className="stat-icon stat-icon-gray"><Users size={18} /></span><span className="stat-label">CANCELLED</span><strong>{overview.cancelled_count}</strong><small>False alarms &amp; withdrawn alerts</small></div>
          </section>

          <section id="operations-map" className="admin-map-card"><div className="admin-card-header"><div><span className="eyebrow">LIVE RESPONSE</span><h2>Incident map <span className="map-live-dot" /></h2></div><span className="map-marker-legend"><i /> {locatedCount} located</span></div><MapView incidents={incidents} onSelect={setSelected} /><div className="map-footer"><span><MapPin size={14} /> {incidents.length} incidents on this view</span><span>MAP DATA © OPENSTREETMAP CONTRIBUTORS</span></div></section>

          <section id="incident-queue" className="admin-queue-card"><div className="admin-card-header queue-header"><div><span className="eyebrow">THE PEOPLE WHO NEED US</span><h2>Incident queue</h2></div><div className="filter-shell"><Filter size={15} /><select value={filter} onChange={(event) => { setLoading(true); setFilter(event.target.value) }} aria-label="Filter incidents by status"><option value="ALL">All incidents</option><option value="ACTIVE">Active</option><option value="ACKNOWLEDGED">Acknowledged</option><option value="RESOLVED">Resolved</option><option value="CANCELLED">Cancelled</option></select><ChevronDown size={14} /></div></div>
            <div className="table-scroll"><table className="incident-table"><thead><tr><th>INCIDENT</th><th>PERSON</th><th>LOCATION</th><th>REPORTED</th><th>STATUS</th><th>RESPONSE</th></tr></thead><tbody>
              {incidents.map((incident) => <tr key={incident.id} className={selected?.id === incident.id ? 'row-selected' : ''} onClick={() => setSelected(incident)}><td><span className="queue-category"><span className="queue-alert-icon"><Siren size={15} /></span><span><strong>{categoryName[incident.category]}</strong><small>INC-{String(incident.id).padStart(4, '0')}</small></span></span></td><td><span className="table-person">{incident.user.name}</span><small className="table-email">{incident.user.email}</small></td><td>{incident.latitude != null ? <a className="table-location" href={`https://www.google.com/maps?q=${incident.latitude},${incident.longitude}`} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}><MapPin size={13} /> View map</a> : <span className="table-unavailable">Not shared</span>}</td><td><span className="table-time">{timeLabel(incident.created_at)}</span></td><td><Pill value={incident.status} /></td><td><div className="row-actions">{incident.status === 'ACTIVE' && <button className="action-button action-ack" disabled={busyId === incident.id} onClick={(event) => { event.stopPropagation(); updateIncident(incident, 'ACKNOWLEDGED') }}><Check size={13} /> Acknowledge</button>}{['ACTIVE', 'ACKNOWLEDGED'].includes(incident.status) && <button className="action-button action-resolve" disabled={busyId === incident.id} onClick={(event) => { event.stopPropagation(); updateIncident(incident, 'RESOLVED') }}>Resolve <ArrowUpRight size={13} /></button>}{!['ACTIVE', 'ACKNOWLEDGED'].includes(incident.status) && <span className="closed-label">Closed</span>}</div></td></tr>)}
              {!incidents.length && <tr><td className="table-empty" colSpan="6">{loading ? 'Loading incidents…' : 'No incidents match this view.'}</td></tr>}
            </tbody></table></div>
            <div className="queue-footer"><span><CircleDot size={13} /> Status updates are recorded for incident history.</span><span>SHOWING UP TO 250 MOST RECENT</span></div>
          </section>
        </div>
        <footer className="admin-footer"><Brand compact /><span>MEHFOOZ INTERNAL DASHBOARD · PRIVATE ALERTS ONLY</span></footer>
      </main>
      {selected && <div className="detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null) }}><aside className="incident-detail" role="dialog" aria-modal="true" aria-labelledby="detail-heading"><div className="detail-topline"><span className="eyebrow">INCIDENT INC-{String(selected.id).padStart(4, '0')}</span><button className="icon-button" aria-label="Close incident details" onClick={() => setSelected(null)}>×</button></div><div className="detail-status"><Pill value={selected.status} /><span>{timeLabel(selected.created_at)}</span></div><h2 id="detail-heading">{categoryName[selected.category]}</h2><p className="detail-person"><span className="admin-avatar">{selected.user.name.slice(0, 1).toUpperCase()}</span><span><strong>{selected.user.name}</strong><small>{selected.user.email}</small></span></p><div className="detail-section"><span className="eyebrow">SHARED LOCATION</span>{selected.latitude != null ? <><MapView incidents={[selected]} onSelect={() => {}} /><a className="location-link detail-map-link" href={`https://www.google.com/maps?q=${selected.latitude},${selected.longitude}`} target="_blank" rel="noreferrer"><MapPin size={14} /> {selected.latitude.toFixed(5)}, {selected.longitude.toFixed(5)} <ArrowUpRight size={13} /></a></> : <div className="detail-no-location"><MapPin size={16} /> Location wasn’t available when the alert was sent.</div>}</div><div className="detail-section detail-notifications"><span className="eyebrow">CONTACT NOTIFICATIONS</span>{selected.notifications.length ? selected.notifications.map((notice) => <div className="notification-row" key={notice.id}><span className={`notification-dot notification-${notice.status.toLowerCase()}`} /><span><strong>{notice.recipient_email}</strong><small>{notice.status.toLowerCase()}{notice.error_message ? ` · ${notice.error_message}` : ''}</small></span></div>) : <p>No notification attempts were recorded.</p>}</div>{selected.details && <div className="detail-section"><span className="eyebrow">ADDITIONAL DETAILS</span><p className="detail-notes">{selected.details}</p></div>}{selectedIsOpen && <div className="detail-actions">{selected.status === 'ACTIVE' && <button className="button button-outline" disabled={busyId === selected.id} onClick={() => updateIncident(selected, 'ACKNOWLEDGED')}><Check size={16} /> Acknowledge</button>}<button className="button button-primary resolve-detail" disabled={busyId === selected.id} onClick={() => updateIncident(selected, 'RESOLVED')}><Check size={16} /> Mark resolved</button></div>}<div className="detail-disclaimer"><ShieldCheck size={15} /> This dashboard coordinates within Mehfooz. It does not notify public emergency services.</div></aside></div>}
    </div>
  )
}
