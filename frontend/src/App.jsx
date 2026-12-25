import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import api from './services/api'

const AdminPage = lazy(() => import('./pages/AdminPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))

function AppRoutes() {
  const navigate = useNavigate()
  const [session, setSession] = useState(null)
  const [checking, setChecking] = useState(() => Boolean(localStorage.getItem('mehfooz_token')))

  useEffect(() => {
    const token = localStorage.getItem('mehfooz_token')
    if (!token) return
    api.get('/auth/me')
      .then(({ data }) => setSession({ user: data }))
      .catch(() => {
        localStorage.removeItem('mehfooz_token')
        setSession(null)
      })
      .finally(() => setChecking(false))
  }, [])

  function login(data) {
    localStorage.setItem('mehfooz_token', data.access_token)
    setSession({ user: data.user })
    navigate(data.user.role === 'ADMIN' ? '/admin' : '/', { replace: true })
  }

  function logout() {
    localStorage.removeItem('mehfooz_token')
    setSession(null)
    navigate('/login', { replace: true })
  }

  if (checking) return <div className="loading-screen"><span className="loading-mark">m</span><span>Making space for your safety…</span></div>
  return (
    <Suspense fallback={<div className="loading-screen"><span className="loading-mark">m</span><span>Making space for your safety…</span></div>}>
      <Routes>
        <Route path="/login" element={session ? <Navigate to={session.user.role === 'ADMIN' ? '/admin' : '/'} replace /> : <LoginPage onLogin={login} />} />
        <Route path="/admin-login" element={session ? <Navigate to={session.user.role === 'ADMIN' ? '/admin' : '/'} replace /> : <LoginPage onLogin={login} />} />
        <Route path="/" element={!session ? <Navigate to="/login" replace /> : session.user.role === 'ADMIN' ? <Navigate to="/admin" replace /> : <DashboardPage user={session.user} onLogout={logout} />} />
        <Route path="/admin" element={!session ? <Navigate to="/login" replace /> : session.user.role !== 'ADMIN' ? <Navigate to="/" replace /> : <AdminPage user={session.user} onLogout={logout} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return <BrowserRouter><AppRoutes /></BrowserRouter>
}
