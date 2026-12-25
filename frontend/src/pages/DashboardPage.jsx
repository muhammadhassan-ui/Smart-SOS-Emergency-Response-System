import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowDownRight, ArrowUpRight, Bell, Check, Clock3,
  Cross, Flame, Heart, LocateFixed, LogOut, MapPin, Plus, Shield, ShieldCheck, Siren,
  Sparkles, Trash2, UserRound, X,
} from 'lucide-react'
import Brand from '../components/Brand'
import api, { getErrorMessage } from '../services/api'

const categories = [
  { value: 'PERSONAL_SAFETY', label: 'Personal safety', icon: Shield, tone: 'lavender' },
  { value: 'MEDICAL_EMERGENCY', label: 'Medical emergency', icon: Cross, tone: 'mint' },
  { value: 'ROAD_ACCIDENT', label: 'Road accident', icon: ArrowDownRight, tone: 'amber' },
  { value: 'FIRE_EMERGENCY', label: 'Fire emergency', icon: Flame, tone: 'rose' },
  { value: 'OTHER', label: 'Something else', icon: AlertTriangle, tone: 'blue' },
]

const labels = Object.fromEntries(categories.map(({ value, label }) => [value, label]))
const activeStatuses = ['ACTIVE', 'ACKNOWLEDGED']
const dateLabel = (value) => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

function notificationSummary(incident) {
  const counts = incident.notifications.reduce((summary, item) => {
    summary[item.status] = (summary[item.status] || 0) + 1
    return summary
  }, {})
  const result = []
  if (counts.SENT) result.push(`${counts.SENT} sent`)
  if (counts.FAILED) result.push(`${counts.FAILED} failed`)
  if (counts.SKIPPED) result.push(`${counts.SKIPPED} not configured`)
  return result.length ? `Email: ${result.join(', ')}` : 'No trusted contacts configured'
}

function StatusPill({ status }) {
  return <span className={`status-pill status-${status.toLowerCase()}`}><i />{status.toLowerCase()}</span>
}

function Location({ incident }) {
  return incident.latitude != null
    ? <a className="location-link" href={`https://www.google.com/maps?q=${incident.latitude},${incident.longitude}`} target="_blank" rel="noreferrer"><MapPin size={14} /> {incident.latitude.toFixed(4)}, {incident.longitude.toFixed(4)}</a>
    : <span className="muted"><MapPin size={14} /> Location not shared</span>
}

export default function DashboardPage({ user, onLogout }) {
  const [contacts, setContacts] = useState([])
  const [incidents, setIncidents] = useState([])
  const [selectedCategory, setSelectedCategory] = useState('PERSONAL_SAFETY')
  const [details, setDetails] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiSuggestion, setAiSuggestion] = useState(null)
  const [aiError, setAiError] = useState('')
  const [aiFallbackPending, setAiFallbackPending] = useState(false)
  const [contactForm, setContactForm] = useState({ name: '', email: '', phone: '' })
  const [contactOpen, setContactOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [busyContact, setBusyContact] = useState(false)
  const [message, setMessage] = useState(null)
  const [loadError, setLoadError] = useState('')
  const requestLock = useRef(false)
  const hasActive = incidents.some((incident) => activeStatuses.includes(incident.status))

  const refresh = useCallback(async () => {
    try {
      const [contactsResponse, incidentsResponse] = await Promise.all([api.get('/contacts'), api.get('/incidents')])
      setContacts(contactsResponse.data)
      setIncidents(incidentsResponse.data)
      setLoadError('')
    } catch (error) {
      setLoadError(getErrorMessage(error))
    }
  }, [])

  // oxlint-disable-next-line react/set-state-in-effect -- state changes happen after API requests settle.
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => {
    if (!message) return undefined
    const timer = window.setTimeout(() => setMessage(null), 6500)
    return () => window.clearTimeout(timer)
  }, [message])

  function updateDetails(value) {
    setDetails(value)
    setAiSuggestion(null)
    setAiError('')
    setAiFallbackPending(false)
  }

  async function fetchAISuggestion() {
    const { data } = await api.post('/ai/suggest', { details: details.trim() })
    setAiSuggestion(data)
    setSelectedCategory(data.category)
    return data
  }

  async function requestAISuggestion() {
    if (!details.trim() || aiLoading || aiSuggestion || busy || hasActive) return
    setAiLoading(true)
    setAiError('')
    try {
      await fetchAISuggestion()
    } catch (error) {
      setAiError(getErrorMessage(error))
    } finally {
      setAiLoading(false)
    }
  }

  function getLocation() {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null)
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
      )
    })
  }

  async function triggerSOS({ skipAI = false } = {}) {
    if (busy || requestLock.current || aiLoading || hasActive) return
    if (!skipAI && !details.trim()) {
      setAiError('Gemini needs a short incident note to classify this alert.')
      setAiFallbackPending(true)
      return
    }

    requestLock.current = true
    setBusy(true)
    setMessage({
      kind: 'info',
      text: skipAI
        ? 'Getting your location… you can still send an alert if location sharing is unavailable.'
        : 'Gemini is classifying your note while we check your location…',
    })
    try {
      const locationPromise = getLocation()
      let suggestion = skipAI ? null : aiSuggestion
      if (!skipAI && !suggestion) {
        setAiLoading(true)
        setAiError('')
        setAiFallbackPending(false)
        try {
          suggestion = await fetchAISuggestion()
        } catch (error) {
          setAiError(getErrorMessage(error))
          setAiFallbackPending(true)
          return
        } finally {
          setAiLoading(false)
        }
      }

      const location = await locationPromise
      const category = suggestion?.category ?? selectedCategory
      const incidentDetails = suggestion
        ? `${details.trim()}\n\nAI summary: ${suggestion.summary}`
        : details.trim() || null
      const { data } = await api.post('/incidents', {
        category,
        details: incidentDetails,
        ...location,
      })
      const sent = data.notifications.filter((item) => item.status === 'SENT').length
      const failed = data.notifications.filter((item) => item.status === 'FAILED').length
      const skipped = data.notifications.filter((item) => item.status === 'SKIPPED').length
      let outcome = data.notifications.length
        ? `${sent} email${sent === 1 ? '' : 's'} sent${failed ? ` · ${failed} failed` : ''}${skipped ? ` · ${skipped} not configured` : ''}.`
        : 'No trusted contacts are added yet.'
      if (!location) outcome = `Alert created. Location unavailable; ${outcome.toLowerCase()}`
      const aiOutcome = suggestion
        ? `Gemini classified this as ${labels[category]}.`
        : 'This alert was sent without AI using your selected category.'
      setMessage({
        kind: failed || skipAI ? 'warning' : 'success',
        text: `Your emergency is active. ${aiOutcome} ${outcome}`,
      })
      await refresh()
    } catch (error) {
      setMessage({ kind: 'error', text: getErrorMessage(error) })
    } finally {
      setBusy(false)
      requestLock.current = false
    }
  }

  function sendWithoutAI() {
    setAiFallbackPending(false)
    setAiError('')
    void triggerSOS({ skipAI: true })
  }

  async function addContact(event) {
    event.preventDefault()
    setBusyContact(true)
    try {
      await api.post('/contacts', contactForm)
      setContactForm({ name: '', email: '', phone: '' })
      setContactOpen(false)
      setMessage({ kind: 'success', text: 'Your trusted contact has been added.' })
      await refresh()
    } catch (error) {
      setMessage({ kind: 'error', text: getErrorMessage(error) })
    } finally {
      setBusyContact(false)
    }
  }

  async function deleteContact(id) {
    try {
      await api.delete(`/contacts/${id}`)
      setContacts((current) => current.filter((contact) => contact.id !== id))
      setMessage({ kind: 'success', text: 'Trusted contact removed.' })
    } catch (error) {
      setMessage({ kind: 'error', text: getErrorMessage(error) })
    }
  }

  async function cancelIncident(incident) {
    try {
      await api.post(`/incidents/${incident.id}/cancel`)
      setMessage({ kind: 'success', text: 'Your alert is marked cancelled on the Mehfooz dashboard.' })
      await refresh()
    } catch (error) {
      setMessage({ kind: 'error', text: getErrorMessage(error) })
    }
  }

  const activeIncident = incidents.find((incident) => activeStatuses.includes(incident.status))
  return (
    <div className="app-shell">
      <header className="user-header"><Brand /><nav className="header-links"><a href="#trusted-people">My people</a><a href="#history">My activity</a></nav><div className="header-user"><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><div><strong>{user.name}</strong><small>PERSONAL ACCOUNT</small></div><button className="icon-button" title="Sign out" onClick={onLogout}><LogOut size={17} /></button></div></header>
      {message && <div className={`toast toast-${message.kind}`} role="status"><span>{message.kind === 'success' ? <Check size={17} /> : <AlertTriangle size={17} />}</span>{message.text}<button onClick={() => setMessage(null)} aria-label="Dismiss"><X size={15} /></button></div>}
      {loadError && <div className="page-alert"><AlertTriangle size={17} /> {loadError} <button onClick={refresh}>Try again</button></div>}
      <main className="dashboard-main">
        <section className="welcome-strip">
          <div><span className="eyebrow">YOUR SAFETY, YOUR WAY <span className="eyebrow-line" /></span><h1>Good to have you here, {user.name.split(' ')[0]}.</h1><p>Your people are close. And if you need them, it only takes a moment.</p></div>
          <div className="welcome-seal"><ShieldCheck size={20} /><span>YOUR CIRCLE<br /><strong>IS HERE FOR YOU</strong></span></div>
        </section>

        <section className="sos-layout" aria-label="Emergency alert">
          <div className={`sos-card ${hasActive ? 'sos-card-active' : ''}`}>
            <div className="sos-head"><div><span className="eyebrow eyebrow-dark">{hasActive ? 'YOUR ALERT IS LIVE' : 'NEED HELP RIGHT NOW?'}</span><h2>{hasActive ? 'We’re here with you.' : 'A little help is one tap away.'}</h2><p>{hasActive ? 'Your alert is recorded. Check its email delivery status below.' : 'Choose what’s happening, then send an alert to your trusted contacts.'}</p></div><div className="signal-graphic"><span /><span /><span /><Siren size={24} /></div></div>
            <div className="category-label"><span>WHAT’S HAPPENING?</span><small>Pick the closest match</small></div>
            <div className="category-grid">{categories.map(({ value, label, icon: Icon, tone }) => <button key={value} className={`category-option ${selectedCategory === value ? 'selected' : ''}`} aria-pressed={selectedCategory === value} onClick={() => setSelectedCategory(value)} disabled={hasActive}><span className={`category-icon tone-${tone}`}><Icon size={17} /></span><span>{label}</span>{selectedCategory === value && <span className="selected-check"><Check size={11} /></span>}</button>)}</div>
            <div className="ai-assist">
              <label className="incident-details-label" htmlFor="incident-details">
                <span>OPTIONAL NOTE <small>Shared with your contacts and the operations dashboard when you send SOS.</small></span>
                <span className="details-count">{details.length}/500</span>
              </label>
              <textarea
                id="incident-details"
                maxLength={500}
                value={details}
                onChange={(event) => updateDetails(event.target.value)}
                placeholder="Briefly describe what is happening so Gemini can classify it…"
                disabled={hasActive}
              />
              <div className="ai-run-info">
                <div className="ai-description">
                  <span className="ai-badge"><Sparkles size={14} /> GEMINI AI · RUNS ON SOS</span>
                  <p>Type a note, then choose Get AI suggestion to preview without sending SOS. Send SOS also runs Gemini automatically. Only this note goes to Google; account details, contacts, and GPS are excluded. Avoid names or identifying details.</p>
                </div>
                <button
                  type="button"
                  className="ai-suggest-button"
                  onClick={requestAISuggestion}
                  disabled={!details.trim() || aiLoading || Boolean(aiSuggestion) || busy || hasActive}
                >
                  <Sparkles size={14} /> {aiLoading ? 'Thinking…' : aiSuggestion ? 'Suggestion ready' : 'Get AI suggestion'}
                </button>
              </div>
              {aiError && !aiFallbackPending && <p className="ai-error" role="alert">{aiError}</p>}
              {aiFallbackPending && (
                <div className="ai-fallback" role="alert">
                  <strong>AI could not be used for this alert.</strong>
                  <p>{aiError} You can still send SOS with your selected category.</p>
                  <div className="ai-fallback-actions">
                    <button type="button" className="button button-outline" onClick={() => setAiFallbackPending(false)}>Go back</button>
                    <button type="button" className="button button-primary" onClick={sendWithoutAI} disabled={busy}>Send SOS without AI</button>
                  </div>
                </div>
              )}
              {aiSuggestion && (
                <div className="ai-result" role="status">
                  <div className="ai-result-heading"><Sparkles size={15} /><strong>Gemini used for this alert</strong></div>
                  <div className="ai-result-row"><span>Category</span><strong>{labels[aiSuggestion.category]}</strong></div>
                  <div className="ai-result-row"><span>Summary</span><strong>{aiSuggestion.summary}</strong></div>
                  {aiSuggestion.input_tokens != null && <small className="ai-token-count">This request used {aiSuggestion.input_tokens} input + {aiSuggestion.output_tokens ?? 0} output tokens.</small>}
                </div>
              )}
              <p className="ai-safety-note">Gemini applies its category and adds a labeled summary to this alert. AI can be wrong; if it is unavailable or you cannot add a note, you can send SOS using your selected category instead.</p>
            </div>
            <div className="sos-action-row"><button type="button" className={`sos-button ${hasActive ? 'sos-button-disabled' : ''}`} onClick={() => triggerSOS()} disabled={busy || aiLoading || hasActive} aria-label="Send SOS alert"><span className="sos-ring" /><Siren size={22} /><strong>{busy ? aiLoading ? 'AI CHECKING…' : 'SENDING…' : aiLoading ? 'AI THINKING…' : hasActive ? 'ALERT ACTIVE' : 'SEND SOS'}</strong></button><div className="sos-action-copy"><span><LocateFixed size={15} /> LOCATION SHARING</span><p>{aiLoading ? 'Gemini is classifying your note…' : busy ? 'Checking GPS permission…' : 'Your location is shared only with your alert.'}</p></div></div>
            <div className="sos-footnote"><ShieldCheck size={14} /> Alerts go to your trusted contacts and this dashboard—not emergency services.</div>
          </div>
          <aside className="support-column">
            <div className={`live-card ${activeIncident ? 'live-card-on' : ''}`}><div className="support-card-top"><span className="support-icon"><Activity size={18} /></span><span className="live-tag"><i /> {activeIncident ? 'IN PROGRESS' : 'ALL CLEAR'}</span></div><p className="support-kicker">CURRENT STATUS</p>{activeIncident ? <><h3>{labels[activeIncident.category]}</h3><span className="status-detail">Started {dateLabel(activeIncident.created_at)}</span><p className="card-muted">Recorded on the Mehfooz dashboard. {notificationSummary(activeIncident)}.</p><button className="button button-cancel" onClick={() => cancelIncident(activeIncident)}><X size={15} /> Cancel this alert</button></> : <><h3>You’re all clear.</h3><p className="card-muted">Your safety circle is ready whenever you need it.</p><span className="last-check"><Check size={13} /> Ready if you need help</span></>}</div>
            <div className="reassurance-card"><div className="support-card-top"><span className="support-icon support-icon-warm"><Heart size={17} /></span><span className="small-cap">YOUR PEOPLE, FIRST</span></div><p className="reassurance-copy">Keep your circle close. <strong>We’ll help them find you</strong> when you ask.</p><a href="#trusted-people" className="text-link">Manage your circle <ArrowUpRight size={14} /></a><div className="reassurance-art"><span>♡</span><i /><i /><i /></div></div>
          </aside>
        </section>

        <div className="section-rule"><span>YOUR SAFETY CIRCLE</span><i /></div>
        <section id="trusted-people" className="content-grid">
          <div className="content-card people-card"><div className="section-heading"><div><span className="eyebrow">THE PEOPLE YOU TRUST</span><h2>Your circle <span className="count-badge">{contacts.length}</span></h2></div><button className="button button-outline" onClick={() => setContactOpen(true)}><Plus size={16} /> Add someone</button></div>
            {contacts.length ? <div className="people-list">{contacts.map((contact, index) => <div className="person-row" key={contact.id}><span className={`person-avatar person-${index % 4}`}><UserRound size={17} /></span><span className="person-copy"><strong>{contact.name}</strong><small>{contact.email}{contact.phone ? ` · ${contact.phone}` : ''}</small></span><span className="contact-ready"><span /> IN YOUR CIRCLE</span><button className="icon-button remove-button" onClick={() => deleteContact(contact.id)} title={`Remove ${contact.name}`}><Trash2 size={16} /></button></div>)}</div> : <div className="empty-people"><span className="empty-people-icon"><Heart size={20} /></span><div><strong>Your circle starts with someone you trust.</strong><p>Add a contact so they can be there when you need them.</p></div><button className="button button-outline" onClick={() => setContactOpen(true)}>Add first person <Plus size={15} /></button></div>}
            <div className="people-footnote"><Shield size={14} /> Contact details stay private and are only used for alerts you choose to send.</div>
          </div>
          <aside className="ready-card"><div className="ready-card-icon"><Bell size={18} /></div><span className="eyebrow">A GENTLE REMINDER</span><h3>Prepared feels a little more peaceful.</h3><p>Keep at least one trusted contact in your circle and allow location access when you need an alert.</p><div className="ready-progress"><span style={{ width: contacts.length ? '100%' : '38%' }} /></div><small>{contacts.length ? 'YOUR SAFETY CIRCLE IS SET UP' : 'ADD A CONTACT TO GET STARTED'}</small><div className="ready-sprig">✳</div></aside>
        </section>

        <div className="section-rule section-rule-history"><span>YOUR RECENT ACTIVITY</span><i /></div>
        <section id="history" className="content-card history-card"><div className="section-heading"><div><span className="eyebrow">HERE WHEN YOU NEED IT</span><h2>Recent alerts</h2></div><span className="history-count"><Clock3 size={15} /> {incidents.length} total</span></div>
          {incidents.length ? <div className="incident-list">{incidents.slice(0, 8).map((incident) => <article className="incident-row" key={incident.id}><span className={`incident-type-icon tone-${categories.find((item) => item.value === incident.category)?.tone}`}><Siren size={17} /></span><div className="incident-row-main"><strong>{labels[incident.category]}</strong><small>{dateLabel(incident.created_at)} · {notificationSummary(incident)}</small></div><div className="incident-row-location"><Location incident={incident} /></div><StatusPill status={incident.status} /></article>)}</div> : <div className="empty-history"><span><Activity size={19} /></span><div><strong>Nothing to report.</strong><p>Your past alerts will appear here, just in case you need them.</p></div></div>}
        </section>
        <footer className="app-footer"><Brand compact /><span>MEHFOOZ · YOUR SAFETY CIRCLE, CLOSE AT HAND</span><a href="#top" onClick={(event) => { event.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>Back to top ↑</a></footer>
      </main>
      {contactOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setContactOpen(false) }}><section className="contact-modal" role="dialog" aria-modal="true" aria-labelledby="modal-heading"><div className="modal-heading"><span className="modal-icon"><Heart size={19} /></span><button className="icon-button" onClick={() => setContactOpen(false)} aria-label="Close dialog"><X size={18} /></button></div><span className="eyebrow">YOUR PEOPLE, YOUR CHOICE</span><h2 id="modal-heading">Add to your circle.</h2><p>They’ll only receive an email when you send an alert.</p><form className="contact-form" onSubmit={addContact}><label>Name<input required minLength="2" maxLength="100" value={contactForm.name} onChange={(event) => setContactForm({ ...contactForm, name: event.target.value })} placeholder="Their name" /></label><label>Email address<input required type="email" value={contactForm.email} onChange={(event) => setContactForm({ ...contactForm, email: event.target.value })} placeholder="friend@example.com" /></label><label>Phone <span className="optional-label">OPTIONAL</span><input type="tel" maxLength="30" value={contactForm.phone} onChange={(event) => setContactForm({ ...contactForm, phone: event.target.value })} placeholder="+1 (555) 000-0000" /></label><button className="button button-primary modal-submit" disabled={busyContact}>{busyContact ? 'Adding…' : 'Add trusted person'} <ArrowUpRight size={16} /></button></form></section></div>}
    </div>
  )
}
