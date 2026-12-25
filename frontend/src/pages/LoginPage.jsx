import { useState } from 'react'
import { ArrowRight, HeartHandshake, LockKeyhole, Mail, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import api, { getErrorMessage } from '../services/api'
import Brand from '../components/Brand'

export default function LoginPage({ onLogin }) {
  const [registering, setRegistering] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const { data } = await api.post(registering ? '/auth/register' : '/auth/login', form)
      onLogin(data)
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-art">
        <Brand />
        <div className="art-copy">
          <span className="eyebrow eyebrow-light"><span className="pulse-dot" /> A LITTLE MORE PEACE OF MIND</span>
          <h1>Because feeling safe<br />should feel <em>simple.</em></h1>
          <p>One tap connects the people who care about you—with your location and the context they need.</p>
        </div>
        <div className="art-foot"><span>PRIVATE BY DESIGN</span><span>BUILT AROUND YOUR PEOPLE</span></div>
        <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
        <div className="art-stamp"><ShieldCheck size={18} /> Your safety circle</div>
      </section>
      <section className="auth-form-wrap">
        <div className="auth-card">
          <div className="mobile-brand"><Brand /></div>
          <div className="auth-kicker"><span className="mini-icon"><HeartHandshake size={18} /></span> YOUR PERSONAL SAFETY SPACE</div>
          <h2>{registering ? 'Make it yours.' : 'Welcome back.'}</h2>
          <p className="auth-subtitle">{registering ? 'Create your account and add the people you trust.' : 'Your people are just one sign-in away.'}</p>
          <form onSubmit={submit} className="auth-form">
            {registering && <label>Your name<div className="input-shell"><input required minLength="2" maxLength="100" autoComplete="name" placeholder="How should we address you?" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></div></label>}
            <label>Email address<div className="input-shell"><Mail size={17} /><input type="email" required autoComplete="email" placeholder="you@example.com" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div></label>
            <label>Password<div className="input-shell"><LockKeyhole size={17} /><input type="password" required minLength={registering ? 10 : 1} maxLength="128" autoComplete={registering ? 'new-password' : 'current-password'} placeholder={registering ? 'At least 10 characters' : 'Enter your password'} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></div></label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <button className="button button-primary auth-submit" disabled={busy}>{busy ? 'One moment…' : registering ? 'Create my account' : 'Sign in'} <ArrowRight size={17} /></button>
          </form>
          <p className="auth-switch">{registering ? 'Already part of Mehfooz?' : 'New to Mehfooz?'} <button type="button" onClick={() => { setError(''); setRegistering(!registering) }}>{registering ? 'Sign in' : 'Create your account'}</button></p>
          <p className="auth-privacy"><ShieldCheck size={14} /> Your contacts and location are only shared when you ask for help.</p>
          <Link className="admin-login-link" to="/admin-login">Operations team? Admin sign in</Link>
        </div>
        <div className="auth-bottom">MADE FOR THE MOMENTS THAT MATTER <span>•</span> MEHFOOZ 2026</div>
      </section>
    </main>
  )
}
