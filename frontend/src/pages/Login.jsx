import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Field, Spinner } from '../components/ui.jsx';

const PORTALS = {
  customer: {
    label: 'কাস্টমার', english: 'Customer portal', icon: '🚗',
    headline: 'আপনার পরের যাত্রা শুরু হোক এখান থেকে',
    description: 'ড্রাইভার খুঁজুন, ভাড়া দেখুন, আর বুকিং এক জায়গায় সামলান।',
    shell: 'from-blue-950 via-blue-900 to-brand-700',
    accent: 'text-blue-700', button: 'bg-blue-700 hover:bg-blue-800',
    selected: 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/20',
  },
  driver: {
    label: 'ড্রাইভার', english: 'Driver portal', icon: '🛞',
    headline: 'আপনার কাজ ও যাত্রা পরিচালনা করুন',
    description: 'বুকিং অনুরোধ, availability, প্রোফাইল ও আয়ের তথ্য দেখুন।',
    shell: 'from-emerald-950 via-emerald-900 to-teal-700',
    accent: 'text-emerald-700', button: 'bg-emerald-700 hover:bg-emerald-800',
    selected: 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/20',
  },
  admin: {
    label: 'অ্যাডমিন', english: 'Admin portal', icon: '🛡️',
    headline: 'DriveMate পরিচালনা কেন্দ্রে স্বাগতম',
    description: 'ড্রাইভার যাচাই, booking activity ও platform overview দেখুন।',
    shell: 'from-slate-950 via-slate-900 to-violet-900',
    accent: 'text-violet-700', button: 'bg-violet-700 hover:bg-violet-800',
    selected: 'border-violet-600 bg-violet-50 ring-2 ring-violet-500/20',
  },
};

export default function Login() {
  const { role } = useParams();
  const portal = role ? PORTALS[role] : null;
  const { login } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ username: '', password: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (role && !portal) return <Navigate to="/login" replace />;

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!form.username.trim() || !form.password) {
      setError('ইমেইল বা ইউজারনেম এবং password দিন।');
      return;
    }
    setBusy(true);
    try {
      await login(form.username.trim(), form.password, role);
      toast(`${portal.label} portal-এ স্বাগতম!`, 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!portal) {
    return (
      <section className="bg-gradient-to-b from-slate-50 to-white px-4 py-14 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-5xl">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-4 py-2 text-sm font-semibold text-brand-700">
              <span>🔐</span> Role-based access
            </span>
            <h1 className="mt-5 text-3xl font-extrabold text-slate-900 sm:text-4xl">আপনার login portal বেছে নিন</h1>
            <p className="mt-3 text-slate-600">আপনার account-এর role অনুযায়ী নির্দিষ্ট portal-এ সাইন ইন করুন।</p>
          </div>

          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {Object.entries(PORTALS).map(([key, item]) => (
              <Link
                key={key}
                to={`/login/${key}`}
                className="card group p-6 transition hover:-translate-y-1 hover:border-brand-300 hover:shadow-lg"
              >
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-3xl transition group-hover:scale-105">
                  {item.icon}
                </span>
                <p className={`mt-5 text-xs font-bold uppercase tracking-[0.16em] ${item.accent}`}>{item.english}</p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">{item.label} লগইন</h2>
                <p className="mt-2 min-h-12 text-sm leading-6 text-slate-500">{item.description}</p>
                <span className={`mt-5 inline-flex items-center gap-2 font-semibold ${item.accent}`}>
                  portal-এ যান <span aria-hidden="true">→</span>
                </span>
              </Link>
            ))}
          </div>

          <p className="mt-7 text-center text-sm text-slate-500">
            নতুন কাস্টমার বা ড্রাইভার?{' '}
            <Link to="/register" className="font-semibold text-brand-700 hover:underline">অ্যাকাউন্ট তৈরি করুন</Link>
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className={`relative isolate min-h-[calc(100vh-9rem)] overflow-hidden bg-gradient-to-br ${portal.shell} px-4 py-10 sm:px-6 sm:py-14`}>
      <div className="pointer-events-none absolute -left-24 top-10 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-0 h-96 w-96 rounded-full bg-cyan-300/10 blur-3xl" />

      <div className="relative mx-auto grid min-h-[min(680px,75vh)] max-w-5xl overflow-hidden rounded-[2rem] bg-white shadow-2xl shadow-slate-950/20 md:grid-cols-[0.92fr_1.08fr]">
        <div className="relative hidden flex-col justify-between overflow-hidden p-10 text-white md:flex lg:p-12">
          <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-transparent" />
          <Link to="/" className="relative inline-flex w-fit items-center gap-2 text-xl font-extrabold">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/15">{portal.icon}</span>
            <span>DriveMate</span>
          </Link>
          <div className="relative">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-white/70">{portal.english}</p>
            <h1 className="mt-4 text-4xl font-extrabold leading-tight">{portal.headline}</h1>
            <p className="mt-4 max-w-sm leading-7 text-white/75">{portal.description}</p>
          </div>
          <div className="relative flex items-center gap-3 text-sm text-white/70">
            <span className="h-px w-10 bg-white/40" /> Secure role-based access
          </div>
        </div>

        <div className="flex flex-col justify-center p-6 sm:p-10 lg:p-14">
          <Link to="/" className="mb-8 inline-flex w-fit items-center gap-2 text-lg font-extrabold md:hidden">
            <span>{portal.icon}</span><span className="text-brand-800">DriveMate</span>
          </Link>
          <Link to="/login" className="mb-6 inline-flex w-fit items-center gap-2 text-sm font-semibold text-slate-500 hover:text-slate-800">
            <span aria-hidden="true">←</span> সব portal
          </Link>

          <div className="mb-7">
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold ${portal.selected}`}>
              <span>{portal.icon}</span>{portal.english}
            </span>
            <h2 className="mt-4 text-3xl font-extrabold text-slate-900">সাইন ইন করুন</h2>
            <p className="mt-2 text-sm text-slate-500">{portal.label} account দিয়ে চালিয়ে যান।</p>
          </div>

          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label="ইমেইল বা ইউজারনেম">
              <input className="input" value={form.username} onChange={set('username')} autoComplete="username" autoFocus />
            </Field>
            <Field label="পাসওয়ার্ড">
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'} className="input pr-12" value={form.password}
                  onChange={set('password')} autoComplete="current-password"
                />
                <button
                  type="button" onClick={() => setShowPwd((visible) => !visible)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500 hover:text-brand-700"
                  aria-label={showPwd ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখান'}
                >
                  {showPwd ? '🙈' : '👁️'}
                </button>
              </div>
            </Field>

            {error && <p role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

            <button type="submit" disabled={busy} className={`btn w-full !py-3 text-white shadow-lg ${portal.button}`}>
              {busy && <Spinner />} {portal.label} হিসেবে লগইন
            </button>
          </form>

          {role !== 'admin' && (
            <p className="mt-6 text-center text-sm text-slate-500">
              নতুন account? <Link to="/register" className={`font-semibold hover:underline ${portal.accent}`}>এখানে তৈরি করুন</Link>
            </p>
          )}
          {import.meta.env.DEV && (
            <p className="mt-5 rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-500">
              Demo: {role === 'customer' ? 'customer1' : role === 'driver' ? 'rahim' : 'admin'} / 1234
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
