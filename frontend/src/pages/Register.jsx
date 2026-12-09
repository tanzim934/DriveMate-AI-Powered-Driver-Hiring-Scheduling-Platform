import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Field, Spinner } from '../components/ui.jsx';

const ROLES = [
  { key: 'customer', label: 'কাস্টমার', desc: 'ড্রাইভার বুক করুন' },
  { key: 'driver', label: 'ড্রাইভার', desc: 'কাজ পেতে আবেদন করুন' },
];

export default function Register() {
  const { register } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ username: '', email: '', phone: '', password: '', role: 'customer' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) {
      setError('পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে');
      return;
    }
    setBusy(true);
    try {
      await register(form);
      toast('অ্যাকাউন্ট তৈরি হয়েছে 🎉', 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-[80vh] place-items-center bg-gradient-to-b from-brand-900 to-brand-700 px-4 py-12">
      <div className="card w-full max-w-md p-8">
        <h1 className="text-center text-2xl font-extrabold text-brand-800">নতুন অ্যাকাউন্ট</h1>

        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <div className="grid grid-cols-2 gap-3">
            {ROLES.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => setForm((f) => ({ ...f, role: r.key }))}
                className={`rounded-xl border p-3 text-left transition ${
                  form.role === r.key ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-500/30' : 'border-slate-200 hover:border-brand-300'
                }`}
              >
                <p className="font-semibold text-slate-800">{r.label}</p>
                <p className="text-xs text-slate-500">{r.desc}</p>
              </button>
            ))}
          </div>

          <Field label="ইউজারনেম">
            <input className="input" value={form.username} onChange={set('username')} autoComplete="username" />
          </Field>
          <Field label="ইমেইল">
            <input type="email" className="input" value={form.email} onChange={set('email')} autoComplete="email" />
          </Field>
          <Field label="ফোন নম্বর">
            <input className="input" value={form.phone} onChange={set('phone')} autoComplete="tel" />
          </Field>
          <Field label="পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)">
            <input
              type="password"
              className="input"
              value={form.password}
              onChange={set('password')}
              autoComplete="new-password"
            />
          </Field>

          {error && <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}

          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy && <Spinner />} অ্যাকাউন্ট তৈরি করুন
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-500">
          আগে থেকেই অ্যাকাউন্ট আছে?{' '}
          <Link to="/login" className="font-semibold text-brand-700 hover:underline">
            সাইন ইন করুন
          </Link>
        </p>
      </div>
    </div>
  );
}
