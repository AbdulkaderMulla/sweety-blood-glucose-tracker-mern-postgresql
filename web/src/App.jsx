import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowDown, ArrowRight, ArrowUp, Bell, CalendarDays, Check, ChevronDown,
  ChevronRight, CircleHelp, Clock3, Droplet, Heart, LayoutDashboard,
  LogOut, Menu, Pencil, Plus, ShieldCheck, Sparkles, Target, Trash2, X,
} from 'lucide-react';
import { request } from './api.js';

const slotLabels = {
  morning: 'Morning (fasting)',
  after_breakfast: 'After breakfast',
  after_lunch: 'After lunch',
  after_dinner: 'After dinner',
};
const todayString = () => {
  const date = new Date();
  const offset = date.getTimezoneOffset();
  return new Date(date.valueOf() - offset * 60_000).toISOString().slice(0, 10);
};
const formatLongDate = (value) => new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const formatDate = (value) => new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

export default function App() {
  const [session, setSession] = useState(() => ({ token: localStorage.getItem('sweety_token'), user: null }));
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [selectedDate, setSelectedDate] = useState(todayString());
  const [reportMode, setReportMode] = useState('daily');
  const [report, setReport] = useState(null);
  const [monthReadings, setMonthReadings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const [mobileNav, setMobileNav] = useState(false);

  useEffect(() => {
    if (!session.token) { setAuthReady(true); return; }
    request('/auth/me', { token: session.token })
      .then(({ user }) => setSession((current) => ({ ...current, user })))
      .catch(() => logout())
      .finally(() => setAuthReady(true));
  }, []);

  const refresh = useCallback(async () => {
    if (!session.token || !session.user) return;
    setLoading(true);
    setLoadError('');
    const [reportResult, monthResult] = await Promise.allSettled([
      request(`/reports?date=${selectedDate}`, { token: session.token }),
      request(`/readings?from=${selectedDate.slice(0, 7)}-01&to=${selectedDate}&limit=100`, { token: session.token }),
    ]);
    if (reportResult.status === 'fulfilled') setReport(reportResult.value);
    else setLoadError(reportResult.reason.message);
    if (monthResult.status === 'fulfilled') setMonthReadings(monthResult.value.items);
    setLoading(false);
  }, [session.token, session.user, selectedDate]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!toast) return undefined;
    const timeout = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  function logout() {
    localStorage.removeItem('sweety_token');
    setSession({ token: null, user: null });
    setReport(null);
    setMonthReadings([]);
    setAuthReady(true);
  }

  function onAuthenticated(data) {
    localStorage.setItem('sweety_token', data.token);
    setSession(data);
  }

  async function removeReading(reading) {
    if (!window.confirm(`Delete the ${slotLabels[reading.slot]} reading of ${reading.value} mg/dl?`)) return;
    try {
      await request(`/readings/${reading.id}`, { method: 'DELETE', token: session.token });
      setToast('Reading deleted.');
      refresh();
    } catch (error) { setToast(error.message); }
  }

  async function saveReading(form) {
    const isEditing = Boolean(form.id);
    const body = { date: form.date, slot: form.slot, value: Number(form.value) };
    await request(isEditing ? `/readings/${form.id}` : '/readings', {
      method: isEditing ? 'PUT' : 'POST',
      token: session.token,
      body: JSON.stringify(body),
    });
    if (form.date !== selectedDate) setSelectedDate(form.date);
    else refresh();
    setModal(null);
    setToast(isEditing ? 'Reading updated.' : 'Reading saved.');
  }

  if (!authReady) return <div className="app-loading"><div className="brand-mark"><Droplet size={21} fill="currentColor" /></div><span>Preparing your space…</span></div>;
  if (!session.token || !session.user) return <AuthScreen mode={authMode} setMode={setAuthMode} onAuthenticated={onAuthenticated} />;

  const reports = report?.reports;
  const activeSummary = reports?.[reportMode] || { count: 0, highest: null, lowest: null, average: null };
  const readings = report?.readings || [];
  const currentDate = report?.date || selectedDate;
  const dateRange = reportMode === 'daily'
    ? formatLongDate(currentDate)
    : `${formatDate(activeSummary.from || currentDate)} — ${formatDate(activeSummary.to || currentDate)}${reportMode === 'previousMonth' ? `, ${new Date(`${activeSummary.from}T12:00:00`).getFullYear()}` : ''}`;

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><Droplet size={21} strokeWidth={2.6} fill="currentColor" /></div>
          <span>sweety<span className="brand-period">.</span></span>
        </div>
        <div className="workspace-label">YOUR HEALTH SPACE</div>
        <nav className="main-nav">
          <button className="nav-item active" onClick={() => setMobileNav(false)}><LayoutDashboard size={18} /><span>Overview</span></button>
          <button className="nav-item" onClick={() => { setReportMode('daily'); setMobileNav(false); document.getElementById('readings')?.scrollIntoView({ behavior: 'smooth' }); }}><Activity size={18} /><span>Daily log</span><span className="nav-count">{readings.length}</span></button>
          <button className="nav-item" onClick={() => { setReportMode('monthToDate'); setMobileNav(false); }}><CalendarDays size={18} /><span>Reports</span></button>
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-card"><div className="privacy-icon"><ShieldCheck size={17} /></div><div><strong>Your data stays yours</strong><span>Only you can see your readings.</span></div></div>
          <div className="profile-row">
            <div className="avatar">{session.user.name?.slice(0, 1).toUpperCase()}</div>
            <div className="profile-copy"><strong>{session.user.name}</strong><span>Personal account</span></div>
            <button className="icon-button profile-menu" title="Sign out" onClick={logout}><LogOut size={17} /></button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileNav((open) => !open)} aria-label="Open navigation"><Menu size={20} /></button>
          <div className="breadcrumb"><span>My health</span><ChevronRight size={14} /><strong>Overview</strong></div>
          <div className="topbar-actions">
            <div className="date-select"><CalendarDays size={16} /><input aria-label="Report date" type="date" max={todayString()} value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} /></div>
            <button className="icon-button top-notice" aria-label="Notifications"><Bell size={18} /><i /></button>
            <button className="avatar top-avatar" onClick={logout} title="Sign out">{session.user.name?.slice(0, 1).toUpperCase()}</button>
          </div>
        </header>

        <div className="page-wrap">
          <section className="welcome-row">
            <div>
              <div className="eyebrow"><Sparkles size={14} /> YOUR DAILY CHECK-IN</div>
              <h1>{greeting()}, {session.user.name?.split(' ')[0]} <span className="wave">✦</span></h1>
              <p>Small check-ins add up to a healthier picture.</p>
            </div>
            <button className="primary-button add-button" onClick={() => setModal({ date: selectedDate })}><Plus size={18} /> Add reading</button>
          </section>

          {loadError && <div className="page-alert"><CircleHelp size={17} /><span>{loadError}</span><button onClick={refresh}>Try again</button></div>}

          <section className="hero-card">
            <div className="hero-content">
              <div className="hero-kicker"><span className="live-dot" /> YOUR GLUCOSE AT A GLANCE</div>
              <div className="hero-title-line"><h2>Consistency is a kind of care.</h2><span className="hero-sparkle">✳</span></div>
              <p>Keep an eye on your patterns and celebrate every check-in.</p>
              <div className="hero-progress-row"><div className="progress-copy"><strong>{readings.length} <span>of 4 readings</span></strong><span>{readings.length >= 4 ? 'Beautiful work — you’re all checked in.' : `${4 - readings.length} ${4 - readings.length === 1 ? 'check-in' : 'check-ins'} left for ${currentDate === todayString() ? 'today' : formatDate(currentDate)}`}</span></div><button className="hero-cta" onClick={() => setModal({ date: selectedDate })}>Log a reading <ArrowRight size={15} /></button></div>
              <div className="progress-track"><div style={{ width: `${Math.min(readings.length, 4) * 25}%` }} /></div>
            </div>
            <div className="hero-art" aria-hidden="true"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-glow" /><div className="hero-drop"><Droplet size={74} strokeWidth={1.15} fill="currentColor" /></div><div className="hero-sun">✦</div><div className="hero-star star-a">✧</div><div className="hero-star star-b">·</div><div className="hero-mini-heart"><Heart size={18} fill="currentColor" /></div></div>
            <div className="hero-curve" />
          </section>

          <section className="summary-section">
            <div className="section-heading"><div><h2>Your report</h2><p>Numbers tell a story. Here's yours.</p></div><div className="report-tabs" role="tablist" aria-label="Report period">
              <button role="tab" aria-selected={reportMode === 'daily'} className={reportMode === 'daily' ? 'selected' : ''} onClick={() => setReportMode('daily')}>Daily</button>
              <button role="tab" aria-selected={reportMode === 'monthToDate'} className={reportMode === 'monthToDate' ? 'selected' : ''} onClick={() => setReportMode('monthToDate')}>This month</button>
              <button role="tab" aria-selected={reportMode === 'previousMonth'} className={reportMode === 'previousMonth' ? 'selected' : ''} onClick={() => setReportMode('previousMonth')}>Last month</button>
            </div></div>
            <div className="period-line"><span>{dateRange}</span><span className="period-note"><span className="period-dot" />{loading ? 'Updating…' : `${activeSummary.count || 0} ${activeSummary.count === 1 ? 'reading' : 'readings'}`}</span></div>
            <div className="metric-grid">
              <MetricCard icon={<Activity size={18} />} tone="lavender" label="Average glucose" value={activeSummary.average == null ? '—' : activeSummary.average.toFixed(1)} unit={activeSummary.average == null ? '' : 'mg/dl'} note={activeSummary.average == null ? 'No readings yet' : 'Across this period'} />
              <MetricCard icon={<ArrowUp size={18} />} tone="peach" label="Highest reading" value={activeSummary.highest ?? '—'} unit={activeSummary.highest == null ? '' : 'mg/dl'} note={activeSummary.highest == null ? 'Waiting on your first check-in' : 'Your top reading'} />
              <MetricCard icon={<ArrowDown size={18} />} tone="mint" label="Lowest reading" value={activeSummary.lowest ?? '—'} unit={activeSummary.lowest == null ? '' : 'mg/dl'} note={activeSummary.lowest == null ? 'A fresh start awaits' : 'Your lowest reading'} />
              <MetricCard icon={<Target size={18} />} tone="cream" label="Logged readings" value={activeSummary.count ?? 0} unit="total" note={reportMode === 'daily' ? 'A maximum of 4 each day' : 'Every check-in counts'} />
            </div>
          </section>

          <div className="content-grid">
            <section className="panel readings-panel" id="readings">
              <div className="panel-header"><div><div className="panel-title-line"><h2>Daily readings</h2><span className="soft-count">{readings.length}</span></div><p>{formatLongDate(currentDate)}</p></div><button className="text-button" onClick={() => setReportMode('daily')}>See daily report <ArrowRight size={15} /></button></div>
              {readings.length === 0 ? <EmptyReadings onAdd={() => setModal({ date: selectedDate })} /> : <div className="reading-list">{readings.map((reading) => <ReadingRow key={reading.id} reading={reading} onEdit={() => setModal(reading)} onDelete={() => removeReading(reading)} />)}</div>}
              <button className="add-inline" onClick={() => setModal({ date: selectedDate })}><span><Plus size={16} /></span> Add a reading <ArrowRight size={15} /></button>
            </section>

            <section className="panel trend-panel">
              <div className="panel-header"><div><div className="panel-title-line"><h2>Your month in view</h2><span className="trend-badge"><Activity size={12} /> TREND</span></div><p>Daily averages · {new Date(`${selectedDate}T12:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</p></div><button className="icon-button small-icon" onClick={() => setReportMode('monthToDate')} title="View this month"><ArrowRight size={16} /></button></div>
              <TrendChart readings={monthReadings.filter((reading) => reading.date >= `${selectedDate.slice(0, 7)}-01`)} selectedDate={selectedDate} />
              <div className="chart-caption"><span><i /> Glucose reading</span><span className="chart-window"><span>{selectedDate.slice(0, 7)}-01</span><ArrowRight size={12} /><span>{selectedDate}</span></span></div>
              <div className="insight-box"><div className="insight-icon"><Sparkles size={15} /></div><p>{monthReadings.length ? 'You’re building a thoughtful record of your health. Keep showing up for yourself.' : 'Your first reading will start your trend line. One little step at a time.'}</p></div>
            </section>
          </div>

          <footer className="page-footer"><span><Heart size={13} fill="currentColor" /> Made for the little things that matter.</span><button onClick={() => setToast('Sweety helps you track readings and is not a substitute for medical advice.')}>A gentle reminder <ArrowRight size={13} /></button></footer>
        </div>
      </main>

      {mobileNav && <button className="nav-scrim" aria-label="Close menu" onClick={() => setMobileNav(false)} />}
      {modal && <ReadingModal reading={modal} token={session.token} onClose={() => setModal(null)} onSave={saveReading} />}
      {toast && <div className="toast"><Check size={16} />{toast}</div>}
    </div>
  );
}

function MetricCard({ icon, tone, label, value, unit, note }) {
  return <article className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><div className="metric-label">{label}</div><div className="metric-number">{value}<span>{unit}</span></div><div className="metric-note">{note}</div></article>;
}

function EmptyReadings({ onAdd }) {
  return <div className="empty-state"><div className="empty-illustration"><div className="empty-circle"><Droplet size={25} /></div><span>✦</span></div><h3>A new day, a fresh start</h3><p>No readings for this day yet. When you're ready, add your first check-in.</p><button className="subtle-button" onClick={onAdd}><Plus size={15} /> Add your first reading</button></div>;
}

function ReadingRow({ reading, onEdit, onDelete }) {
  return <div className="reading-row"><div className={`slot-icon slot-${reading.slot}`}><Clock3 size={17} /></div><div className="reading-info"><strong>{slotLabels[reading.slot]}</strong><span>{reading.date}</span></div><div className="reading-value">{reading.value}<span>mg/dl</span></div><div className="row-actions"><button className="icon-button" aria-label="Edit reading" onClick={onEdit}><Pencil size={15} /></button><button className="icon-button delete-action" aria-label="Delete reading" onClick={onDelete}><Trash2 size={15} /></button></div></div>;
}

function TrendChart({ readings, selectedDate }) {
  const data = useMemo(() => {
    const byDate = new Map();
    for (const reading of readings) {
      const day = Number(reading.date.slice(-2));
      const values = byDate.get(day) || [];
      values.push(Number(reading.value));
      byDate.set(day, values);
    }
    return [...byDate].sort(([a], [b]) => a - b).map(([day, values]) => ({ day, value: values.reduce((sum, value) => sum + value, 0) / values.length }));
  }, [readings]);
  if (data.length < 2) return <div className="chart-empty"><div className="chart-empty-line"><span className={data.length ? 'has-point' : ''} /></div><div>{data.length ? `${data[0].value.toFixed(0)} mg/dl · ${formatDate(selectedDate)}` : 'Your readings will appear here'}</div></div>;
  const min = Math.min(...data.map((point) => point.value)) - 14;
  const max = Math.max(...data.map((point) => point.value)) + 14;
  const range = Math.max(max - min, 1);
  const x = (index) => 14 + index * (272 / Math.max(data.length - 1, 1));
  const y = (value) => 113 - ((value - min) / range) * 88;
  const points = data.map((point, index) => `${x(index)},${y(point.value)}`).join(' ');
  const area = `${x(0)},120 ${points} ${x(data.length - 1)},120`;
  return <div className="chart-wrap"><div className="chart-ylabels"><span>{Math.ceil(max)}</span><span>{Math.round((max + min) / 2)}</span><span>{Math.floor(min)}</span></div><svg className="trend-chart" viewBox="0 0 300 140" preserveAspectRatio="none" role="img" aria-label="Glucose readings trend"><defs><linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#8e7ac8" stopOpacity=".22" /><stop offset="100%" stopColor="#8e7ac8" stopOpacity="0" /></linearGradient></defs><line x1="14" y1="25" x2="286" y2="25" className="chart-gridline" /><line x1="14" y1="69" x2="286" y2="69" className="chart-gridline" /><line x1="14" y1="113" x2="286" y2="113" className="chart-gridline" /><polygon points={area} fill="url(#trend-fill)" /><polyline points={points} className="chart-line" />{data.map((point, index) => <circle key={point.day} cx={x(index)} cy={y(point.value)} r="3.1" className="chart-point" />)}</svg><div className="chart-xlabels"><span>{data[0].day} {new Date(`${selectedDate.slice(0, 7)}-01T12:00:00`).toLocaleDateString('en-US', { month: 'short' })}</span><span>{data.at(-1).day}</span></div></div>;
}

function ReadingModal({ reading, onClose, onSave }) {
  const isEditing = Boolean(reading.id);
  const [date, setDate] = useState(reading.date || todayString());
  const [slot, setSlot] = useState(reading.slot || 'morning');
  const [value, setValue] = useState(reading.value ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError('');
    if (!value && value !== 0) { setError('Please enter a glucose value.'); return; }
    if (!Number.isInteger(Number(value)) || Number(value) < 40 || Number(value) > 600) { setError('Value must be between 40 and 600 mg/dl.'); return; }
    if (date > todayString()) { setError('Date cannot be in the future.'); return; }
    setSaving(true);
    try { await onSave({ id: reading.id, date, slot, value }); }
    catch (saveError) { setError(saveError.message); setSaving(false); }
  }

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="reading-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><div><div className="modal-kicker"><span className="modal-kicker-dot" /> A LITTLE CHECK-IN</div><h2 id="modal-title">{isEditing ? 'Edit your reading' : 'Add a reading'}</h2><p>Every little check-in helps you see the bigger picture.</p></div><button className="icon-button modal-close" onClick={onClose} aria-label="Close"><X size={19} /></button></div><form onSubmit={submit}><label className="form-label">Date<div className="input-shell"><CalendarDays size={17} /><input type="date" max={todayString()} value={date} onChange={(event) => setDate(event.target.value)} /></div></label><label className="form-label">Time slot<div className="select-shell"><Clock3 size={17} /><select value={slot} onChange={(event) => setSlot(event.target.value)}>{Object.entries(slotLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select><ChevronDown size={16} /></div></label><label className="form-label">Glucose value <span className="label-unit">mg/dl</span><div className="input-shell glucose-input"><Droplet size={18} /><input type="number" min="40" max="600" step="1" inputMode="numeric" placeholder="e.g. 105" value={value} onChange={(event) => setValue(event.target.value)} autoFocus /><span>mg/dl</span></div></label>{error && <div className="form-error" role="alert"><CircleHelp size={15} />{error}</div>}<div className="modal-note"><ShieldCheck size={16} /><span>Your readings are private and only visible to you.</span></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="primary-button" disabled={saving}>{saving ? 'Saving…' : isEditing ? <><Check size={16} /> Save changes</> : <><Plus size={16} /> Save reading</>}</button></div></form></section></div>;
}

function AuthScreen({ mode, setMode, onAuthenticated }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const path = mode === 'signup' ? '/auth/register' : '/auth/login';
      const data = await request(path, { method: 'POST', body: JSON.stringify({ name, email, password }) });
      onAuthenticated(data);
    } catch (requestError) { setError(requestError.message); setBusy(false); }
  }

  return <main className="auth-page"><div className="auth-orb orb-left" /><div className="auth-orb orb-right" /><div className="auth-card"><div className="brand-lockup auth-brand"><div className="brand-mark"><Droplet size={21} strokeWidth={2.6} fill="currentColor" /></div><span>sweety<span className="brand-period">.</span></span></div><div className="auth-badge"><Heart size={14} fill="currentColor" /> A LITTLE CARE, EVERY DAY</div><h1>{mode === 'login' ? 'Welcome back.' : 'Let’s make room for better days.'}</h1><p className="auth-subtitle">{mode === 'login' ? 'Your health journey is right where you left it.' : 'Create a calm, private space for your glucose journey.'}</p><form onSubmit={submit} className="auth-form">{mode === 'signup' && <label className="form-label">Your name<input className="plain-input" type="text" autoComplete="name" required minLength="2" maxLength="80" placeholder="How should we call you?" value={name} onChange={(event) => setName(event.target.value)} /></label>}<label className="form-label">Email address<input className="plain-input" type="email" autoComplete="email" required placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} /></label><label className="form-label">Password<input className="plain-input" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength="8" placeholder="At least 8 characters" value={password} onChange={(event) => setPassword(event.target.value)} /></label>{error && <div className="form-error" role="alert"><CircleHelp size={15} />{error}</div>}<button className="primary-button auth-submit" disabled={busy}>{busy ? 'One moment…' : mode === 'login' ? 'Log in to Sweety' : 'Create my account'}<ArrowRight size={16} /></button></form><div className="auth-switch">{mode === 'login' ? 'New to Sweety?' : 'Already have an account?'} <button onClick={() => { setError(''); setMode(mode === 'login' ? 'signup' : 'login'); }}>{mode === 'login' ? 'Create an account' : 'Log in'}</button></div><div className="auth-footnote"><ShieldCheck size={15} /> Protected by your account sign-in.</div></div><div className="auth-quote"><span>“</span>Healthy habits begin with noticing.<div>— A little reminder from Sweety</div></div></main>;
}
