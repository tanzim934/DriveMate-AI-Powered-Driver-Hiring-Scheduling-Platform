import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useVoice } from '../lib/useVoice.js';
import { homePath } from '../lib/format.js';

const SAMPLE = 'আজকে দুপুর ৩টায় DIU থেকে সাভার যাবো, আবার সন্ধ্যা ৬টায় ব্যাক করবো';

const SERVICES = [
  { key: 'hourly', label: '⏱ ঘণ্টাভিত্তিক (Hourly)', hint: 'আজকে বিকাল ৪টা থেকে ২ ঘণ্টার জন্য গাড়ি লাগবে, ' },
  { key: 'one_way', label: '→ একমুখী (One-Way)', hint: 'কাল সকাল ৯টায় Mirpur থেকে Gulshan যাবো, ' },
  { key: 'round_trip', label: '⇄ রাউন্ড-ট্রিপ (Round-Trip)', hint: 'শুক্রবার সকাল ১০টায় DIU থেকে Savar যাবো আর বিকাল ৫টায় ফিরবো, ' },
];

const STEPS = ['আপনার রুট বলুন', 'AI বিশ্লেষণ', 'বিস্তারিত কনফার্ম করুন', 'ড্রাইভার ম্যাচ'];
const FEATURES = [
  { text: '✓ ভেরিফাইড ড্রাইভার', pos: 'left-0 top-4', tone: 'text-emerald-700' },
  { text: '✓ শতভাগ নিরাপদ যাত্রা', pos: 'right-0 top-2', tone: 'text-emerald-700' },
  { text: '⏰ ২৪/৭ বুকিং', pos: 'right-0 bottom-24', tone: 'text-brand-700' },
  { text: '💰 স্বচ্ছ মূল্য', pos: 'left-2 bottom-6', tone: 'text-brand-700' },
];

export default function Landing() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [text, setText] = useState('');

  const appendText = useCallback((t) => setText((prev) => (prev ? `${prev} ${t}` : t)), []);
  const voice = useVoice(appendText);

  const submit = (e) => {
    e.preventDefault();
    const msg = text.trim();
    if (!msg) return;
    // লগইন না থাকলে বার্তা sessionStorage-এ রেখে login-এ পাঠাই; লগইনের পরে কাস্টমার ড্যাশবোর্ডে বার্তা ফিরে পাওয়া যায়
    sessionStorage.setItem('dm_pending_message', msg);
    if (!user) navigate('/login');
    else navigate(user.role === 'customer' ? '/customer' : homePath(user.role));
  };

  return (
    <div>
      {/* ---------- Hero ---------- */}
      <section className="relative overflow-hidden bg-gradient-to-b from-sky-50 via-white to-slate-50">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:py-20">
          <div>
            <h1 className="text-4xl font-extrabold leading-tight text-slate-900 sm:text-5xl">
              দেশের সেরা <span className="text-brand-600">AI-দ্বারা</span>
              <br />
              পরিচালিত ড্রাইভার সার্ভিস!
            </h1>
            <p className="mt-4 text-lg text-slate-600">
              সহজ কথায় আপনার রুট বলুন, মুহূর্তেই ভেরিফাইড ড্রাইভার বুক করুন।
            </p>

            {/* AI text booking box */}
            <form onSubmit={submit} className="card mt-8 p-5">
              <p className="mb-2 text-sm font-semibold text-slate-500">AI text Booking Box</p>
              <div className="relative">
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  placeholder={`যেমন: '${SAMPLE}'...`}
                  className="input resize-none pr-24"
                />
                <div className="absolute right-3 top-3 flex gap-2">
                  <button
                    type="button"
                    onClick={voice.toggle}
                    disabled={!voice.supported}
                    title={voice.supported ? 'ভয়েসে বলুন' : 'এই browser-এ voice নেই'}
                    className={`grid h-9 w-9 place-items-center rounded-full text-sm transition ${
                      voice.listening ? 'animate-pulse bg-red-500 text-white' : 'bg-brand-50 text-brand-700 hover:bg-brand-100'
                    } disabled:opacity-40`}
                  >
                    🎙️
                  </button>
                  <button
                    type="button"
                    onClick={() => setText(SAMPLE)}
                    title="উদাহরণ বসান"
                    className="grid h-9 w-9 place-items-center rounded-full bg-brand-50 text-sm text-brand-700 hover:bg-brand-100"
                  >
                    ✨
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {SERVICES.map((s) => (
                  <button key={s.key} type="button" className="chip" onClick={() => setText(s.hint)}>
                    {s.label}
                  </button>
                ))}
              </div>

              <button type="submit" disabled={!text.trim()} className="btn-primary mt-4 w-full">
                ড্রাইভার খুঁজুন
              </button>
            </form>
          </div>

          {/* Illustration: CSS দিয়ে তৈরি phone mockup */}
          <div className="relative mx-auto hidden h-[440px] w-full max-w-md sm:block">
            <div className="absolute inset-4 rounded-full bg-gradient-to-br from-brand-700 to-brand-900 opacity-95" />
            <div className="absolute left-1/2 top-8 w-60 -translate-x-1/2 rounded-[2.2rem] border-[10px] border-slate-900 bg-white p-3 shadow-2xl">
              <div className="rounded-xl bg-brand-700 p-3 text-sm font-bold text-white">DriveMate</div>
              <div className="mt-3 space-y-2">
                {['DIU → Savar · ৳750', 'Mirpur → Gulshan · ৳650', 'Dhanmondi → Airport · ৳900'].map((r) => (
                  <div key={r} className="rounded-lg border border-slate-200 p-2 text-xs font-medium text-slate-700">
                    🚗 {r}
                  </div>
                ))}
              </div>
              <div className="mt-3 h-20 rounded-lg bg-gradient-to-br from-sky-100 to-brand-100" />
            </div>
            {FEATURES.map((f) => (
              <span
                key={f.text}
                className={`absolute ${f.pos} rounded-full bg-white px-3 py-2 text-xs font-semibold shadow-lg ${f.tone}`}
              >
                {f.text}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- How it works ---------- */}
      <section className="border-y border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-4 px-4 py-8 sm:px-6 md:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s} className="flex items-center gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-700 text-sm font-bold text-white">
                {i + 1}
              </span>
              <span className="font-semibold text-slate-700">{s}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- Service types ---------- */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <h2 className="text-center text-2xl font-bold text-slate-900">আপনার প্রয়োজন অনুযায়ী সার্ভিস</h2>
        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {[
            { icon: '⏱', title: 'ঘণ্টাভিত্তিক', desc: 'কয়েক ঘণ্টার জন্য ড্রাইভার — ঘণ্টা অনুযায়ী ভাড়া।' },
            { icon: '→', title: 'একমুখী', desc: 'এক জায়গা থেকে অন্য জায়গায় যাওয়ার নির্দিষ্ট ট্রিপ।' },
            { icon: '⇄', title: 'রাউন্ড-ট্রিপ', desc: 'যাওয়া ও ফেরা — একই ড্রাইভার, একটাই বুকিং।' },
          ].map((s) => (
            <div key={s.title} className="card p-6 transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-2xl text-brand-700">{s.icon}</div>
              <h3 className="mt-4 font-bold text-slate-800">{s.title}</h3>
              <p className="mt-1 text-sm text-slate-500">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- CTA ---------- */}
      <section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="flex flex-col items-center justify-between gap-6 rounded-3xl bg-gradient-to-r from-brand-700 to-brand-900 p-8 text-white md:flex-row">
          <div>
            <h2 className="text-2xl font-bold">ড্রাইভার হতে চান?</h2>
            <p className="mt-1 text-brand-100">আবেদন করুন, অনুমোদন পেলেই বুকিং নেওয়া শুরু করুন।</p>
          </div>
          <div className="flex gap-3">
            <Link to="/register" className="rounded-xl bg-white px-5 py-2.5 font-semibold text-brand-700 hover:bg-brand-50">
              শুরু করুন
            </Link>
            <Link to="/login" className="rounded-xl border border-white/40 px-5 py-2.5 font-semibold hover:bg-white/10">
              সাইন ইন
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
