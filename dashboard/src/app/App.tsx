import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Database,
  FileClock,
  Gauge,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Radio,
  RefreshCw,
  Search,
  Server,
  Shield,
  ShieldAlert,
  Signal,
  TriangleAlert,
  Users,
  Wifi,
  XCircle,
  Zap,
} from 'lucide-react'
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { invokeFunction } from '../lib/functions'
import { useAuth } from '../features/auth/AuthContext'
import { displayMetric, finiteMetric } from '../features/admin/metrics'

interface OverviewData {
  totalUsers?: number
  registeredUsers?: number
  activeUsers?: number
  registrationsThisPeriod?: number
  commandCount?: number
  featureCount?: number
  apiRequests?: number
  errorCount?: number
  registrations?: Array<{ label: string; count: number }>
  services?: Array<{ label: string; state: string }>
}

interface UserRecord {
  id: string
  full_name?: string | null
  email?: string | null
  created_at?: string | null
  status?: string | null
  email_verified?: boolean
}

interface UserPage {
  users?: UserRecord[]
  page?: number
  pageSize?: number
  total?: number
}

interface GroqStatus {
  configured?: boolean
  valid?: boolean | null
  lastTestedAt?: string | null
  model?: string | null
  availableModels?: string[]
  usage?: { requests?: number; errors?: number }
}

function finiteCount(...candidates: Array<number | undefined>): number {
  const value = candidates.find((candidate) => typeof candidate === 'number')
  return finiteMetric(value) ?? 0
}

function metric(value: number | undefined, fallback = '—'): string {
  const rendered = displayMetric(value)
  return rendered === '—' ? fallback : rendered
}

function PageTitle({ eyebrow, title, description, right }: {
  eyebrow: string
  title: string
  description: string
  right?: ReactNode
}) {
  return (
    <div className="page-title-row">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="page-description">{description}</p>
      </div>
      {right}
    </div>
  )
}

function ConfigNotice() {
  const { configured } = useAuth()
  if (configured) return null
  return (
    <div className="config-notice" role="status">
      <span className="notice-icon"><TriangleAlert size={16} /></span>
      <div>
        <strong>BACKEND CONFIGURATION REQUIRED</strong>
        <p>Google OAuth, Supabase, and live telemetry remain offline until project values are configured.</p>
      </div>
    </div>
  )
}

function LoginPage() {
  const { configured, loading, user, signInWithGoogle } = useAuth()
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const location = useLocation()

  useEffect(() => {
    if (user) return
    const params = new URLSearchParams(location.search)
    const message = params.get('error_description') || params.get('error')
    if (message) setError('Google sign-in did not complete. Return to the access terminal and try again.')
  }, [location.search, user])

  async function handleSignIn() {
    setError('')
    setSubmitting(true)
    try {
      await signInWithGoogle()
    } catch {
      setError('Authentication could not start. Check the Supabase Google OAuth configuration.')
      setSubmitting(false)
    }
  }

  if (loading) return <div className="boot-screen"><span className="boot-mark">RK<span>/</span>800</span><span>CHECKING IDENTITY CHANNEL</span></div>
  if (user) return <Navigate to="/admin" replace />

  return (
    <main className="login-frame">
      <section className="login-visual" aria-label="RK800 system status">
        <div className="grid-overlay" />
        <div className="login-topline"><span>FIELD SYSTEM / RK800</span><span>BUILD 01.04</span></div>
        <div className="radar-panel" aria-hidden="true">
          <div className="radar-ring ring-one" /><div className="radar-ring ring-two" />
          <div className="radar-ring ring-three" /><div className="radar-sweep" />
          <span className="radar-dot dot-one" /><span className="radar-dot dot-two" />
          <span className="radar-cross">+</span>
        </div>
        <div className="visual-copy">
          <p className="eyebrow">TACTICAL INTELLIGENCE / ADMIN CHANNEL</p>
          <h1>Command clarity.<br /><em>Predictive control.</em></h1>
          <p>Secure operations console for RK800 service health, account administration, and aggregate activity.</p>
        </div>
        <div className="login-bottomline">
          <span><span className="tiny-led" /> AUTHORIZATION REQUIRED</span>
          <span>NO ACTIVE SESSION</span>
        </div>
      </section>
      <section className="login-panel">
        <div className="unit-wordmark"><span className="unit-symbol">⌜<b>8</b>⌟</span><span>RK<span>/</span>800</span></div>
        <div className="login-panel-main">
          <p className="eyebrow">SECURE OPERATOR ACCESS</p>
          <h2>Identity<br />verification</h2>
          <p className="login-intro">Authenticate with the verified Google account assigned an administrator role.</p>
          <ConfigNotice />
          {error && <div className="inline-error" role="alert"><ShieldAlert size={16} />{error}</div>}
          <button className="google-button" type="button" onClick={() => void handleSignIn()} disabled={!configured || submitting}>
            <span className="google-g" aria-hidden="true">G</span>
            {submitting ? 'CONNECTING TO AUTH CHANNEL…' : 'CONTINUE WITH GOOGLE'}
            <ChevronRight size={16} />
          </button>
          <div className="access-rule"><Shield size={15} /><span>ACCESS IS GRANTED BY BACKEND ROLE, NOT A SHARED PASSWORD.</span></div>
          {!configured && <p className="setup-note">Connect the selected Supabase project and Google OAuth provider to enable sign-in. No test administrator credentials are embedded.</p>}
        </div>
        <div className="login-panel-footer"><span>ENCRYPTED IDENTITY CHANNEL</span><span>RLS / VERIFIED ACCESS</span></div>
      </section>
    </main>
  )
}

function AdminGate() {
  const { configured, loading, user } = useAuth()
  const [checking, setChecking] = useState(true)
  const [authorized, setAuthorized] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    if (loading) return () => { current = false }
    if (!configured || !user) {
      setChecking(false)
      setAuthorized(false)
      return () => { current = false }
    }
    setChecking(true)
    void invokeFunction<OverviewData>('admin-analytics', { action: 'overview' })
      .then(() => { if (current) { setAuthorized(true); setError('') } })
      .catch((reason: unknown) => {
        if (!current) return
        setAuthorized(false)
        setError(reason instanceof Error ? reason.message : 'Administrator authorization failed.')
      })
      .finally(() => { if (current) setChecking(false) })
    return () => { current = false }
  }, [configured, loading, user])

  if (loading || checking) return <div className="boot-screen"><span className="boot-mark">RK<span>/</span>800</span><span>VERIFYING BACKEND ROLE</span></div>
  if (!user) return <Navigate to="/admin/login" replace />
  if (!authorized) {
    return (
      <main className="denied-screen">
        <div className="denied-card">
          <ShieldAlert size={28} />
          <p className="eyebrow">ACCESS CONTROL / 403</p>
          <h1>Operator role not verified</h1>
          <p>{error || 'This account has not been granted administrator privileges by the backend.'}</p>
          <p className="muted">No frontend password or local override can grant access.</p>
          <button className="secondary-button" onClick={() => window.location.assign('/admin/login')}>RETURN TO SIGN-IN</button>
        </div>
      </main>
    )
  }
  return <AdminLayout />
}

const navItems = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'User management', icon: Users },
  { to: '/admin/analytics', label: 'Activity analytics', icon: Activity },
  { to: '/admin/api-config', label: 'Groq configuration', icon: KeyRound },
]

function AdminLayout() {
  const { user, signOutEverywhere, configured } = useAuth()
  const [signOutError, setSignOutError] = useState('')
  const location = useLocation()
  const currentSection = navItems.find((item) => item.to === location.pathname)?.label ?? 'Operations'

  async function signOut() {
    try {
      await signOutEverywhere()
    } catch {
      setSignOutError('Sign-out could not be confirmed. Retry after the connection returns.')
    }
  }

  return (
    <div className="console-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="unit-symbol small">⌜<b>8</b>⌟</span>
          <div><strong>RK<span>/</span>800</strong><small>OPERATIONS SYSTEM</small></div>
        </div>
        <div className="sidebar-section-label">ADMIN CHANNEL <span>01</span></div>
        <nav aria-label="Administrator navigation" className="side-nav">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <Icon size={16} strokeWidth={1.8} /><span>{label}</span>{label === 'Groq configuration' && <span className="nav-dot" />}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-status">
          <div className="section-caption">SYSTEM TELEMETRY</div>
          <div className={`status-line ${configured ? 'configured' : ''}`}><span className={`status-light ${configured ? 'configured' : 'offline'}`} />{configured ? 'SUPABASE CONFIGURED · UNVERIFIED' : 'BACKEND NOT CONFIGURED'}</div>
          <div className="status-line muted"><Database size={13} /> ROW LEVEL SECURITY</div>
          <div className="status-line muted"><Shield size={13} /> OPERATOR ROLE CHECK</div>
        </div>
        <div className="sidebar-footer"><span>RK800 / ADMIN</span><span>v0.1.0</span></div>
      </aside>
      <main className="main-stage">
        <header className="topbar">
          <div className="breadcrumb"><span>COMMAND</span><ChevronRight size={14} /><strong>{currentSection.toUpperCase()}</strong></div>
          <div className="topbar-right">
            <span className="connection-pill warn"><span className="status-light" />{configured ? 'CONFIG PRESENT · UNVERIFIED' : 'CONFIG REQUIRED'}</span>
            <span className="topbar-divider" />
            <div className="operator-chip"><span className="operator-avatar">{(user?.email?.[0] ?? 'O').toUpperCase()}</span><span className="operator-email">{user?.email ?? 'OPERATOR'}</span></div>
            <button className="icon-button" onClick={() => void signOut()} title="Sign out all sessions" aria-label="Sign out all sessions"><LogOut size={16} /></button>
          </div>
        </header>
        {signOutError && <div className="toast-error" role="alert">{signOutError}</div>}
        <div className="content-stage"><Outlet /></div>
        <footer className="stage-footer"><span>RK800 / ADMINISTRATION</span><span>ACCESS CONTROLLED / AUDITABLE OPERATIONS</span></footer>
      </main>
    </div>
  )
}

function OverviewPage() {
  const { configured } = useAuth()
  const [data, setData] = useState<OverviewData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    if (!configured) { setLoading(false); return }
    setLoading(true); setError('')
    try { setData(await invokeFunction<OverviewData>('admin-analytics', { action: 'overview' })) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Telemetry request failed.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [configured])

  const registrations = data?.registrations ?? []
  const maxRegistration = Math.max(1, ...registrations.map((item) => finiteCount(item.count)))
  return (
    <>
      <PageTitle eyebrow="01 / SYSTEM OVERVIEW" title="Operational picture" description="Account health and service telemetry. Only aggregate activity is shown here." right={<button className="secondary-button refresh-button" onClick={() => void load()} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} /> REFRESH</button>} />
      <ConfigNotice />
      {error && <div className="inline-error page-error" role="alert"><ShieldAlert size={16} />{error}</div>}
      <div className="metric-grid">
        <MetricCard label="REGISTERED USERS" value={loading ? '···' : metric(data?.totalUsers ?? data?.registeredUsers)} icon={<Users size={16} />} note="Verified accounts" tone="olive" />
        <MetricCard label="ACTIVE USERS" value={loading ? '···' : metric(data?.activeUsers)} icon={<Signal size={16} />} note="Current reporting window" tone="phosphor" />
        <MetricCard label="COMMAND REQUESTS" value={loading ? '···' : metric(data?.commandCount)} icon={<Zap size={16} />} note="Aggregate, no transcript access" tone="amber" />
        <MetricCard label="API ERRORS" value={loading ? '···' : metric(data?.errorCount)} icon={<TriangleAlert size={16} />} note="Provider and edge failures" tone={data?.errorCount ? 'red' : 'neutral'} />
      </div>
      <div className="overview-grid">
        <section className="panel registration-panel">
          <div className="panel-heading"><div><p className="eyebrow">ACCOUNT ACTIVITY</p><h2>Registration signal</h2></div><span className="panel-code">REG / 07D</span></div>
          {registrations.length > 0 ? <div className="bar-chart" aria-label="Registration statistics">
            {registrations.map((item) => <div className="bar-col" key={item.label}><span className="bar-value">{item.count}</span><div className="bar-track"><div className="bar-fill" style={{ height: `${Math.max(4, (finiteCount(item.count) / maxRegistration) * 100)}%` }} /></div><span className="bar-label">{item.label}</span></div>)}
          </div> : <EmptyState icon={<FileClock size={19} />} title={configured ? (loading ? 'READING REGISTRATION DATA' : 'NO REGISTRATION SERIES') : 'WAITING FOR BACKEND'} body={configured ? 'The backend has not returned a registration time series.' : 'Connect Supabase to view real registration statistics. No sample data is displayed.'} />}
          <div className="panel-footnote"><span><span className="legend-mark" /> NEW VERIFIED ACCOUNTS</span><span>{data ? `${metric(data.registrationsThisPeriod)} THIS PERIOD` : '—'}</span></div>
        </section>
        <section className="panel status-panel">
          <div className="panel-heading"><div><p className="eyebrow">SERVICE HEALTH</p><h2>Link status</h2></div><Radio size={17} className="panel-icon" /></div>
          <div className="service-list">
            <ServiceRow icon={<Database size={15} />} label="SUPABASE AUTH / DATABASE" state={configured ? 'AWAITING TELEMETRY' : 'NOT CONFIGURED'} tone={configured ? 'amber' : 'red'} />
            <ServiceRow icon={<Server size={15} />} label="EDGE FUNCTIONS" state={configured ? 'ROLE-GATED' : 'OFFLINE'} tone={configured ? 'amber' : 'red'} />
            <ServiceRow icon={<Wifi size={15} />} label="GROQ API" state={data?.services?.find((service) => service.label.toLowerCase().includes('groq'))?.state ?? 'NOT VERIFIED'} tone={data?.services?.some((service) => service.label.toLowerCase().includes('groq') && service.state.toLowerCase() === 'online') ? 'olive' : 'amber'} />
          </div>
          <div className="privacy-callout"><Shield size={15} /><span>ADMIN TELEMETRY IS AGGREGATED. PRIVATE COMMAND CONTENT AND GALLERY DATA ARE NOT EXPOSED.</span></div>
        </section>
      </div>
      <div className="bottom-metrics">
        <MiniMetric label="FEATURES ACTIVE" value={loading ? '···' : metric(data?.featureCount)} icon={<Gauge size={15} />} />
        <MiniMetric label="API REQUESTS" value={loading ? '···' : metric(data?.apiRequests)} icon={<Activity size={15} />} />
        <MiniMetric label="REGISTRATIONS" value={loading ? '···' : metric(data?.registrationsThisPeriod)} icon={<ArrowUpRight size={15} />} />
        <MiniMetric label="LAST SYNC" value={configured && !loading ? 'LIVE QUERY' : 'PENDING'} icon={<Clock3 size={15} />} />
      </div>
    </>
  )
}

function MetricCard({ label, value, icon, note, tone }: { label: string; value: string; icon: ReactNode; note: string; tone: string }) {
  return <section className={`metric-card tone-${tone}`}><div className="metric-top"><span>{label}</span><span className="metric-icon">{icon}</span></div><strong className="metric-value">{value}</strong><span className="metric-note">{note}</span><div className="metric-trace" /></section>
}

function MiniMetric({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return <div className="mini-metric"><span className="mini-icon">{icon}</span><span className="mini-label">{label}</span><strong>{value}</strong></div>
}

function ServiceRow({ icon, label, state, tone }: { icon: ReactNode; label: string; state: string; tone: string }) {
  return <div className="service-row"><span className="service-icon">{icon}</span><span className="service-label">{label}</span><span className={`service-state ${tone}`}><i />{state}</span></div>
}

function EmptyState({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return <div className="empty-state"><span className="empty-icon">{icon}</span><strong>{title}</strong><p>{body}</p></div>
}

function UsersPage() {
  const { configured } = useAuth()
  const [rows, setRows] = useState<UserRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [total, setTotal] = useState(0)
  const pageSize = 20

  async function load() {
    if (!configured) { setLoading(false); return }
    setLoading(true); setError('')
    try {
      const result = await invokeFunction<UserPage>('admin-users', { page, pageSize, search: query.trim() })
      setRows(result.users ?? [])
      setTotal(finiteCount(result.total))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'User retrieval failed.')
      setRows([])
    } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [configured, page, query])

  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <>
      <PageTitle eyebrow="02 / ACCOUNT REGISTRY" title="User management" description="Verified account records returned by the role-gated Admin API. No private command content is available here." right={<span className="count-chip">{metric(total)} RECORDS</span>} />
      <ConfigNotice />
      <section className="panel table-panel">
        <div className="table-toolbar"><div className="table-title"><Users size={16} /><span>ACCOUNT DIRECTORY</span><span className="panel-code">PAGE {String(page).padStart(2, '0')}</span></div><label className="search-field"><Search size={15} /><input aria-label="Search users" placeholder="Search name or verified email" value={query} onChange={(event) => { setPage(1); setQuery(event.target.value) }} /></label></div>
        {error && <div className="inline-error page-error" role="alert"><ShieldAlert size={16} />{error}</div>}
        <div className="table-scroll"><table><thead><tr><th>OPERATOR</th><th>VERIFIED EMAIL</th><th>REGISTERED</th><th>ACCOUNT STATUS</th></tr></thead><tbody>
          {rows.map((user) => <tr key={user.id}><td><span className="user-cell"><span className="user-avatar">{(user.full_name?.[0] ?? user.email?.[0] ?? '?').toUpperCase()}</span><strong>{user.full_name || 'NAME NOT SET'}</strong></span></td><td className="mono-cell">{user.email ?? '—'}{user.email_verified === false && <span className="unverified-tag">UNVERIFIED</span>}</td><td className="mono-cell">{user.created_at ? new Date(user.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: '2-digit' }) : '—'}</td><td><span className={`account-status ${user.status?.toLowerCase() === 'active' ? 'active' : 'paused'}`}><i />{(user.status ?? 'UNKNOWN').toUpperCase()}</span></td></tr>)}
          {!loading && rows.length === 0 && <tr><td colSpan={4}><EmptyState icon={<CircleHelp size={18} />} title={configured ? 'NO MATCHING RECORDS' : 'BACKEND NOT CONFIGURED'} body={configured ? 'Try another search or check the Admin API response.' : 'No example users are shown. Configure Supabase to retrieve real, authorized records.'} /></td></tr>}
          {loading && <tr><td colSpan={4} className="table-loading">REQUESTING AUTHORIZED PAGE…</td></tr>}
        </tbody></table></div>
        <div className="table-footer"><span>RESULTS {total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} OF ${total}` : '—'}</span><div><button className="pager-button" aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={15} /></button><span className="pager-count">{page} / {totalPages}</span><button className="pager-button" aria-label="Next page" disabled={page >= totalPages || loading} onClick={() => setPage((value) => value + 1)}><ChevronRight size={15} /></button></div></div>
      </section>
      <p className="privacy-note"><Shield size={14} /> User list is retrieved by a dedicated Supabase Edge Function. Service-role credentials are never sent to this browser.</p>
    </>
  )
}

function AnalyticsPage() {
  const { configured } = useAuth()
  const [data, setData] = useState<OverviewData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function load() {
    if (!configured) { setLoading(false); return }
    setLoading(true); setError('')
    try { setData(await invokeFunction<OverviewData>('admin-analytics', { action: 'activity' })) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Activity query failed.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [configured])
  const cards = [
    { label: 'COMMAND REQUESTS', value: data?.commandCount, icon: <Zap size={16} />, tone: 'olive' },
    { label: 'FEATURES USED', value: data?.featureCount, icon: <Gauge size={16} />, tone: 'phosphor' },
    { label: 'API REQUESTS', value: data?.apiRequests, icon: <Activity size={16} />, tone: 'amber' },
    { label: 'ERROR EVENTS', value: data?.errorCount, icon: <TriangleAlert size={16} />, tone: 'red' },
  ]
  return <>
    <PageTitle eyebrow="03 / AGGREGATE TELEMETRY" title="Activity analytics" description="Operational counts only. User prompts, messages, biometrics, gallery contents, and unrelated app activity are excluded." right={<button className="secondary-button refresh-button" onClick={() => void load()} disabled={loading}><RefreshCw size={14} className={loading ? 'spin' : ''} /> REFRESH</button>} />
    <ConfigNotice />
    {error && <div className="inline-error page-error" role="alert"><ShieldAlert size={16} />{error}</div>}
    <div className="metric-grid analytics-grid">{cards.map((item) => <MetricCard key={item.label} label={item.label} value={loading ? '···' : metric(item.value)} icon={item.icon} note="Aggregate backend count" tone={item.tone} />)}</div>
    <section className="panel audit-panel"><div className="panel-heading"><div><p className="eyebrow">PRIVACY BOUNDARY</p><h2>What this channel records</h2></div><Shield size={17} className="panel-icon" /></div><div className="audit-grid"><div><CheckCircle2 size={16} /><span>Command count, feature category, provider usage, error category</span></div><div><CheckCircle2 size={16} /><span>Administrator action category and outcome</span></div><div className="excluded"><XCircle size={16} /><span>No transcripts, private messages, gallery URIs, biometrics, or passwords</span></div><div className="excluded"><XCircle size={16} /><span>No unrelated activity inside Instagram or other apps</span></div></div></section>
  </>
}

function ApiConfigPage() {
  const { configured } = useAuth()
  const [status, setStatus] = useState<GroqStatus | null>(null)
  const [candidate, setCandidate] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [selectedModel, setSelectedModel] = useState('')
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function loadStatus() {
    if (!configured) { setLoading(false); return }
    setLoading(true); setError('')
    try {
      const result = await invokeFunction<GroqStatus>('groq-key', { action: 'status' })
      setStatus(result)
      setModels(result.availableModels ?? [])
      setSelectedModel(result.model ?? '')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Credential status unavailable.') }
    finally { setLoading(false) }
  }
  useEffect(() => { void loadStatus() }, [configured])

  async function replaceKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!candidate.trim()) { setError('Enter a candidate key to test and replace the stored credential.'); return }
    const submitted = candidate.trim()
    setCandidate('')
    setWorking(true); setError(''); setNotice('Testing candidate through the protected backend…')
    try {
      const result = await invokeFunction<GroqStatus>('groq-key', { action: 'replace', candidate: submitted })
      setStatus(result)
      setModels(result.availableModels ?? [])
      setSelectedModel(result.model ?? '')
      setNotice('Connection test passed. Backend credential has been replaced; the key is not returned.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Key test failed. Existing valid key remains unchanged.')
      setNotice('')
    } finally { setWorking(false) }
  }

  async function saveModel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedModel) return
    setWorking(true); setError(''); setNotice('Applying model selection…')
    try {
      const result = await invokeFunction<GroqStatus>('groq-key', { action: 'select-model', model: selectedModel })
      setStatus(result)
      setNotice('Model selection saved by the backend.')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Model selection failed.'); setNotice('') }
    finally { setWorking(false) }
  }

  const keyValid = status?.valid === true
  return <>
    <PageTitle eyebrow="04 / PROVIDER CONTROL" title="Groq configuration" description="Credential rotation, model selection, and connectivity checks are handled by a protected Edge Function." right={<span className={`status-badge ${keyValid ? 'positive' : 'caution'}`}><span className="status-light" />{loading ? 'CHECKING' : keyValid ? 'KEY VERIFIED' : status?.configured ? 'KEY NOT VERIFIED' : 'NOT CONFIGURED'}</span>} />
    <ConfigNotice />
    {error && <div className="inline-error page-error" role="alert"><ShieldAlert size={16} />{error}</div>}
    {notice && <div className="inline-success" role="status"><CheckCircle2 size={16} />{notice}</div>}
    <div className="api-layout">
      <section className="panel api-form-panel">
        <div className="panel-heading"><div><p className="eyebrow">SECRET ROTATION</p><h2>Replace API credential</h2></div><KeyRound size={18} className="panel-icon" /></div>
        <p className="panel-copy">A candidate is tested on the server before promotion. Invalid candidates are discarded; an existing working key remains active.</p>
        <form className="credential-form" onSubmit={(event) => void replaceKey(event)}>
          <label htmlFor="groq-candidate">NEW GROQ API KEY</label>
          <input id="groq-candidate" type="password" autoComplete="new-password" value={candidate} onChange={(event) => setCandidate(event.target.value)} placeholder="Paste candidate key for secure test" disabled={!configured || working} />
          <div className="form-hint"><Shield size={13} />TLS to Edge Function. The value is cleared before the request and is never displayed again.</div>
          <button className="primary-button" type="submit" disabled={!configured || working || !candidate.trim()}><KeyRound size={15} />{working ? 'VALIDATING…' : 'TEST & REPLACE KEY'}</button>
        </form>
        <div className="security-stamp"><span className="stamp-led" /><span>ENCRYPTED BACKEND STORAGE</span><span>KEY READBACK DISABLED</span></div>
      </section>
      <section className="panel provider-panel">
        <div className="panel-heading"><div><p className="eyebrow">CONNECTIVITY / MODEL</p><h2>Provider status</h2></div><Radio size={18} className="panel-icon" /></div>
        <div className="provider-status-row"><span>GROQ API LINK</span><strong className={keyValid ? 'green-text' : 'amber-text'}>{loading ? 'CHECKING' : keyValid ? 'VERIFIED' : status?.configured ? 'INVALID / UNKNOWN' : 'NOT CONFIGURED'}</strong></div>
        <div className="provider-status-row"><span>LAST CONNECTION TEST</span><strong>{status?.lastTestedAt ? new Date(status.lastTestedAt).toLocaleString() : 'NO TEST RECORDED'}</strong></div>
        <div className="provider-status-row"><span>REQUEST COUNT</span><strong>{metric(status?.usage?.requests)}</strong></div>
        <div className="provider-status-row"><span>ERROR COUNT</span><strong>{metric(status?.usage?.errors)}</strong></div>
        <form className="model-form" onSubmit={(event) => void saveModel(event)}>
          <label htmlFor="model-choice">AVAILABLE MODEL</label>
          <div className="model-select-row"><select id="model-choice" value={selectedModel} onChange={(event) => setSelectedModel(event.target.value)} disabled={!configured || models.length === 0 || working}><option value="">{models.length ? 'SELECT MODEL' : 'NO VERIFIED MODELS'}</option>{models.map((model) => <option key={model} value={model}>{model}</option>)}</select><button className="secondary-button" type="submit" disabled={!configured || !selectedModel || working}>APPLY</button></div>
        </form>
        {!configured && <p className="setup-note">Connect Supabase and deploy the protected Groq configuration function. No provider key is stored in this dashboard.</p>}
      </section>
    </div>
    <p className="privacy-note"><Shield size={14} /> Encryption and provider secrets remain backend-only. Per-user request limits are enforced before Groq calls.</p>
  </>
}

function AdminRoutes() {
  return <Routes>
    <Route path="/" element={<Navigate to="/admin/login" replace />} />
    <Route path="/admin/login" element={<LoginPage />} />
    <Route path="/admin" element={<AdminGate />}>
      <Route index element={<OverviewPage />} />
      <Route path="users" element={<UsersPage />} />
      <Route path="analytics" element={<AnalyticsPage />} />
      <Route path="api-config" element={<ApiConfigPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/admin/login" replace />} />
  </Routes>
}

export function App() {
  return <BrowserRouter><AdminRoutes /></BrowserRouter>
}
