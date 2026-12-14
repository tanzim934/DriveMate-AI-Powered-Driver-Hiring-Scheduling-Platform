import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useToast } from '../../context/ToastContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SERVICE_LABEL, VEHICLE_LABEL, STATUS_LABEL, fmtDate, fmtTime, taka } from '../../lib/format.js';
import { Empty, Spinner, Stars, StatusBadge } from '../../components/ui.jsx';
import PhotoUploader from '../../components/PhotoUploader.jsx';
import BookingTimeline from '../../components/BookingTimeline.jsx';
import BookingChat from '../../components/BookingChat.jsx';

const TABS = [
  ['requests', 'নতুন অনুরোধ', '📥', 'requested'],
  ['active', 'চলমান ট্রিপ', '🚘', 'accepted'],
  ['history', 'সব বুকিং', '🧾', ''],
  ['availability', 'সময়সূচি', '📅', null],
  ['profile', 'আমার প্রোফাইল', '⚙️', null],
];

const VEHICLES = ['sedan', 'suv', 'microbus', 'pickup'];

export default function DriverDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState('requests');
  const [chatBookingId, setChatBookingId] = useState(null);
  const [driver, setDriver] = useState(null);
  const [earnings, setEarnings] = useState(null);

  const loadEarnings = useCallback(async () => {
    try { setEarnings(await api.driverEarnings()); } catch { /* keep dashboard usable during brief network errors */ }
  }, []);

  useEffect(() => {
    const bookingId = searchParams.get('chat');
    if (!bookingId) return;
    setChatBookingId(bookingId);
    setTab('history');
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    api.driverMe().then(setDriver).catch(() => {});
  }, []);

  useEffect(() => {
    loadEarnings();
    const timer = window.setInterval(loadEarnings, 30000);
    return () => window.clearInterval(timer);
  }, [loadEarnings]);

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const approved = driver?.status === 'approved';
  const refreshDriver = () => api.driverMe().then(setDriver).catch(() => {});

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[220px_1fr]">
      <aside className="card h-fit p-3 lg:sticky lg:top-24">
        <div className="mb-3 rounded-xl bg-brand-50 p-3">
          <p className="text-xs text-slate-500">ড্রাইভার</p>
          <p className="truncate font-semibold">{user.username}</p>
          {driver && <div className="mt-1.5"><StatusBadge status={driver.status} /></div>}
        </div>
        <nav className="space-y-1">
          {TABS.map(([key, label, icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
                tab === key ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <span>{icon}</span>
              {label}
            </button>
          ))}
        </nav>
        <button onClick={handleLogout} className="btn-ghost mt-3 w-full !py-2 text-sm text-red-500">
          লগআউট
        </button>
      </aside>

      <section className="min-w-0 space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="card p-4"><p className="text-xs text-slate-500">সম্পন্ন trip</p><p className="mt-1 text-xl font-extrabold text-slate-800">{earnings?.completed_trips ?? '—'}</p></div>
          <div className="card p-4"><p className="text-xs text-slate-500">মোট trip fare</p><p className="mt-1 text-xl font-extrabold text-slate-800">{earnings ? taka(earnings.gross_fares) : '—'}</p></div>
          <div className="card p-4"><p className="text-xs text-slate-500">Platform fee · {earnings?.commission_percent ?? 10}%</p><p className="mt-1 text-xl font-extrabold text-amber-700">{earnings ? taka(earnings.platform_revenue) : '—'}</p></div>
          <div className="card p-4"><p className="text-xs text-slate-500">আপনার earning · fee বাদে</p><p className="mt-1 text-xl font-extrabold text-emerald-700">{earnings ? taka(earnings.driver_earnings) : '—'}</p></div>
        </div>
        <p className="-mt-4 text-xs text-slate-500">শুধু সম্পন্ন trip-এর fare থেকে ১০% platform fee ধরে হিসাব; এটি payout বা fee collection record নয়।</p>
        {driver && !approved && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            ⏳ আপনার প্রোফাইল <b>{STATUS_LABEL[driver.status] || driver.status}</b> অবস্থায় আছে। অনুমোদন ছাড়া বুকিং গ্রহণ করা যাবে না।
          </div>
        )}

        {tab === 'profile' ? (
          <ProfileTab onSaved={refreshDriver} />
        ) : tab === 'availability' ? (
          <AvailabilityTab />
        ) : (
          <BookingsTab status={TABS.find((t) => t[0] === tab)[3]} chatBookingId={chatBookingId} onBookingChange={loadEarnings} key={tab} />
        )}
      </section>
    </div>
  );
}

/* ======================= বুকিং তালিকা (অনুরোধ / চলমান / সব) ======================= */
function BookingsTab({ status, chatBookingId, onBookingChange }) {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async (quiet = false) => {
    try {
      setItems(await api.bookings(status));
    } catch (err) {
      if (!quiet) toast(err.message, 'error');
    }
  }, [status, toast]);

  useEffect(() => {
    load();
    const t = setInterval(() => load(true), 5000); // স্ট্যাটাস ও নতুন অনুরোধ প্রতি ৫ সেকেন্ডে আপডেট
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (items === null || !chatBookingId) return;
    document.getElementById(`booking-${chatBookingId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [items, chatBookingId]);

  const act = async (id, action, msg) => {
    setBusyId(id);
    try {
      await api.bookingAction(id, action);
      toast(msg, 'success');
      await load();
      if (action === 'complete') await onBookingChange?.();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (items === null) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner className="!h-8 !w-8 !border-brand-200 !border-t-brand-700" />
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <Empty icon="📭" title="এখন কোনো বুকিং নেই">
        নতুন অনুরোধ এলে এখানে দেখা যাবে — প্রতি ৩০ সেকেন্ডে স্বয়ংক্রিয়ভাবে আপডেট হয়।
      </Empty>
    );
  }

  return (
    <div className="space-y-4">
      {items.map((b) => (
        <div key={b.id} id={`booking-${b.id}`} className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-bold text-slate-800">
                {b.pickup_location} → {b.destination || '—'}
              </p>
              <p className="mt-1 text-sm text-slate-500">
                কাস্টমার: <b>{b.customer}</b> · {SERVICE_LABEL[b.service_type]} · {VEHICLE_LABEL[b.vehicle_category]}
              </p>
            </div>
            <StatusBadge status={b.status} />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm">
            <p className="text-slate-600">
              📅 {fmtDate(b.date)} · {fmtTime(b.start_time)} – {fmtTime(b.end_time)}
              {b.return_time && ` · ফেরা ${fmtTime(b.return_time)}`}
            </p>
            <p className="font-bold text-brand-800">{taka(b.total_fare)}</p>
          </div>

          <BookingTimeline booking={b} />
          <BookingChat bookingId={b.id} initiallyOpen={String(b.id) === chatBookingId} />

          {(b.status === 'requested' || b.status === 'accepted') && (
            <div className="mt-4 flex flex-wrap gap-2">
              {b.status === 'requested' && (
                <>
                  <button
                    disabled={busyId === b.id}
                    onClick={() => act(b.id, 'accept', 'বুকিং গ্রহণ করা হয়েছে ✅')}
                    className="btn-success !py-2 text-sm"
                  >
                    {busyId === b.id && <Spinner />} গ্রহণ করুন
                  </button>
                  <button
                    disabled={busyId === b.id}
                    onClick={() => act(b.id, 'reject', 'বুকিং প্রত্যাখ্যান করা হয়েছে')}
                    className="btn-danger !py-2 text-sm"
                  >
                    প্রত্যাখ্যান
                  </button>
                </>
              )}
              {b.status === 'accepted' && (
                <button
                  disabled={busyId === b.id}
                  onClick={() => act(b.id, 'complete', 'ট্রিপ সম্পন্ন হয়েছে 🎉')}
                  className="btn-primary !py-2 text-sm"
                >
                  {busyId === b.id && <Spinner />} ট্রিপ সম্পন্ন
                </button>
              )}
            </div>
          )}

          {b.review && (
            <p className="mt-3 text-sm text-slate-600">
              কাস্টমার রিভিউ: <Stars value={b.review.rating} /> {b.review.comment && `— ${b.review.comment}`}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

/* ======================= প্রোফাইল এডিট ======================= */
function toForm(d) {
  return {
    photo: d.photo || null,
    license_document: Boolean(d.license_document),
    license: d.license || '',
    experience: d.experience ?? 0,
    areas: (d.areas || []).join(', '),
    vehicles: d.vehicles || [],
    hourly_rate: d.rates?.hourly ?? 0,
    one_way_rate: d.rates?.one_way ?? 0,
    round_trip_rate: d.rates?.round_trip ?? 0,
  };
}

function ProfileTab({ onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .driverMe()
      .then((d) => setForm(toForm(d)))
      .catch((err) => toast(err.message, 'error'));
  }, [toast]);

  if (!form) {
    return (
      <div className="grid place-items-center py-16">
        <Spinner className="!h-8 !w-8 !border-brand-200 !border-t-brand-700" />
      </div>
    );
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggleVehicle = (v) =>
    setForm((f) => ({ ...f, vehicles: f.vehicles.includes(v) ? f.vehicles.filter((x) => x !== v) : [...f.vehicles, v] }));

  const save = async (e) => {
    e.preventDefault();
    const body = {
      license: form.license.trim(),
      experience: Number(form.experience),
      areas: form.areas.split(',').map((s) => s.trim()).filter(Boolean),
      vehicles: form.vehicles,
      hourly_rate: Number(form.hourly_rate),
      one_way_rate: Number(form.one_way_rate),
      round_trip_rate: Number(form.round_trip_rate),
    };
    setSaving(true);
    try {
      const d = await api.updateDriverMe(body);
      setForm(toForm(d));
      toast('প্রোফাইল সংরক্ষিত হয়েছে ✅', 'success');
      onSaved?.();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
    <PhotoUploader
      photo={form.photo}
      onUpdated={(d) => {
        // শুধু ছবি বদলাবে; অসংরক্ষিত অন্য ফর্মের তথ্য হারাবে না
        setForm((f) => ({ ...f, photo: d.photo || null }));
        onSaved?.();
      }}
    />
    <LicenseDocumentUploader uploaded={form.license_document} onUpdated={() => setForm(f => ({ ...f, license_document: true }))} />
    <form onSubmit={save} className="card space-y-6 p-6">
      <div>
        <h2 className="text-xl font-bold text-brand-800">আমার প্রোফাইল</h2>
        <p className="mt-1 text-sm text-slate-500">লাইসেন্স বদলালে বা প্রত্যাখ্যাত হলে আবার অনুমোদনের জন্য যাবে।</p>
      </div>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-slate-600">লাইসেন্স নম্বর</span>
        <input className="input" value={form.license} onChange={set('license')} />
      </label>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-slate-600">অভিজ্ঞতা (বছর)</span>
        <input type="number" min="0" max="60" className="input" value={form.experience} onChange={set('experience')} />
      </label>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-slate-600">সার্ভিস এলাকা (কমা দিয়ে আলাদা করুন)</span>
        <input className="input" value={form.areas} onChange={set('areas')} placeholder="Savar, DIU, Dhanmondi" />
      </label>

      <div className="space-y-2">
        <span className="text-sm font-medium text-slate-600">গাড়ির ধরন</span>
        <div className="flex flex-wrap gap-2">
          {VEHICLES.map((v) => {
            const on = form.vehicles.includes(v);
            return (
              <button
                key={v}
                type="button"
                onClick={() => toggleVehicle(v)}
                className={`chip ${on ? '!border-brand-600 !bg-brand-50 !text-brand-700' : ''}`}
              >
                {on ? '✓ ' : ''}
                {VEHICLE_LABEL[v]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {[
          ['hourly_rate', 'ঘণ্টা রেট (৳)'],
          ['one_way_rate', 'একমুখী রেট (৳)'],
          ['round_trip_rate', 'রাউন্ড-ট্রিপ রেট (৳)'],
        ].map(([k, label]) => (
          <label key={k} className="block space-y-1.5">
            <span className="text-sm font-medium text-slate-600">{label}</span>
            <input type="number" min="1" className="input" value={form[k]} onChange={set(k)} />
          </label>
        ))}
      </div>

      <button type="submit" disabled={saving} className="btn-primary w-full">
        {saving && <Spinner />} সংরক্ষণ করুন
      </button>
    </form>
    </div>
  );
}

function LicenseDocumentUploader({ uploaded, onUpdated }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try { await api.uploadLicenseDocument(file); onUpdated?.(); toast('Licence document জমা হয়েছে', 'success'); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };
  return <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
    <div><p className="font-semibold text-slate-800">Licence document</p><p className="text-xs text-slate-500">PDF/JPG/PNG · সর্বোচ্চ ৫ MB · {uploaded ? 'জমা হয়েছে' : 'এখনও জমা হয়নি'}</p></div>
    <label className="btn-ghost cursor-pointer !py-2 text-sm">{busy && <Spinner />} ডকুমেন্ট দিন<input type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" disabled={busy} onChange={upload} /></label>
  </div>;
}

function AvailabilityTab() {
  const toast = useToast();
  const [slots, setSlots] = useState(null);
  const today = new Date();
  const todayValue = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const [selectedDate, setSelectedDate] = useState(todayValue);
  const [month, setMonth] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [form, setForm] = useState({ date: todayValue, start_time: '09:00', end_time: '18:00', is_available: true });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.availability().then(setSlots).catch(err => toast(err.message, 'error')), [toast]);
  useEffect(() => { load(); }, [load]);
  const selectedSlots = (slots || []).filter((slot) => slot.date === selectedDate);
  const monthStart = new Date(month.year, month.month, 1);
  const daysInMonth = new Date(month.year, month.month + 1, 0).getDate();
  const calendarCells = [
    ...Array.from({ length: monthStart.getDay() }, (_, index) => ({ key: `blank-${index}` })),
    ...Array.from({ length: daysInMonth }, (_, index) => {
      const day = index + 1;
      return { day, date: `${month.year}-${String(month.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` };
    }),
  ];
  const monthLabel = monthStart.toLocaleDateString('bn-BD', { month: 'long', year: 'numeric' });
  const moveMonth = (amount) => setMonth((current) => {
    const next = new Date(current.year, current.month + amount, 1);
    return { year: next.getFullYear(), month: next.getMonth() };
  });

  const add = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api.addAvailability(form); toast('সময়সূচি যোগ হয়েছে', 'success'); await load(); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };
  const remove = async (id) => { try { await api.deleteAvailability(id); await load(); } catch (err) { toast(err.message, 'error'); } };
  return <div className="space-y-5">
    <div className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold text-brand-800">Availability calendar</h2><p className="text-sm text-slate-500">দিন বেছে available বা unavailable সময় যোগ করুন।</p></div>
        <div className="flex items-center gap-2"><button type="button" aria-label="আগের মাস" className="btn-ghost !px-3 !py-1.5" onClick={() => moveMonth(-1)}>←</button><b className="min-w-32 text-center text-sm text-slate-700">{monthLabel}</b><button type="button" aria-label="পরের মাস" className="btn-ghost !px-3 !py-1.5" onClick={() => moveMonth(1)}>→</button></div>
      </div>
      <div className="mt-5 grid grid-cols-7 gap-1.5 text-center">
        {['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহস্পতি', 'শুক্র', 'শনি'].map((day) => <span key={day} className="py-2 text-[11px] font-semibold text-slate-400">{day}</span>)}
        {calendarCells.map((cell) => {
          if (!cell.day) return <span key={cell.key} />;
          const daySlots = (slots || []).filter((slot) => slot.date === cell.date);
          const hasFree = daySlots.some((slot) => slot.is_available);
          const hasBusy = daySlots.some((slot) => !slot.is_available);
          const isSelected = selectedDate === cell.date;
          return <button key={cell.date} type="button" disabled={cell.date < todayValue} onClick={() => { setSelectedDate(cell.date); setForm((current) => ({ ...current, date: cell.date })); }}
            className={`relative grid aspect-square min-h-10 place-items-center rounded-xl text-sm transition ${isSelected ? 'bg-brand-700 font-bold text-white shadow' : 'text-slate-700 hover:bg-brand-50'} ${cell.date < todayValue ? 'opacity-45' : ''}`}>
            {cell.day}
            {(hasFree || hasBusy) && <span className="absolute bottom-1 flex gap-0.5">{hasFree && <i className={`h-1 w-1 rounded-full ${isSelected ? 'bg-emerald-200' : 'bg-emerald-500'}`} />}{hasBusy && <i className={`h-1 w-1 rounded-full ${isSelected ? 'bg-amber-200' : 'bg-amber-500'}`} />}</span>}
          </button>;
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500"><span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-emerald-500" /> Available slot</span><span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-full bg-amber-500" /> Unavailable slot</span></div>
    </div>

    <form onSubmit={add} className="card grid gap-4 p-6 sm:grid-cols-2">
      <div className="sm:col-span-2"><h2 className="text-lg font-bold text-brand-800">সময়সূচি যোগ করুন · {new Date(`${selectedDate}T00:00:00`).toLocaleDateString('bn-BD', { day: 'numeric', month: 'long' })}</h2><p className="text-sm text-slate-500">কাস্টমার booking করার আগে এই খালি সময়গুলো দেখতে পারবেন।</p></div>
      <label className="text-sm text-slate-600">তারিখ<input className="input mt-1" type="date" min={todayValue} required value={form.date} onChange={e=>{setForm({...form,date:e.target.value});setSelectedDate(e.target.value);const d=new Date(`${e.target.value}T00:00:00`);setMonth({year:d.getFullYear(),month:d.getMonth()});}} /></label>
      <label className="text-sm text-slate-600">অবস্থা<select className="input mt-1" value={String(form.is_available)} onChange={e=>setForm({...form,is_available:e.target.value==='true'})}><option value="true">Available</option><option value="false">Unavailable</option></select></label>
      <label className="text-sm text-slate-600">শুরু<input className="input mt-1" type="time" required value={form.start_time} onChange={e=>setForm({...form,start_time:e.target.value})} /></label>
      <label className="text-sm text-slate-600">শেষ<input className="input mt-1" type="time" required value={form.end_time} onChange={e=>setForm({...form,end_time:e.target.value})} /></label>
      <div className="sm:col-span-2"><button className="btn-primary" disabled={busy}>{busy && <Spinner />} সময় যোগ করুন</button></div>
    </form>
    <div className="card divide-y divide-slate-100 p-5">
      <h3 className="pb-3 font-bold text-slate-800">{fmtDate(selectedDate)}-এর সময়</h3>
      {slots === null ? <Spinner /> : selectedSlots.length === 0 ? <p className="text-sm text-slate-500">এই দিনে কোনো আলাদা slot নেই। Unavailable সময় না থাকলে default-ভাবে available ধরা হয়।</p> : selectedSlots.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span className="flex items-center gap-2"><i className={`h-2 w-2 rounded-full ${s.is_available?'bg-emerald-500':'bg-amber-500'}`} />{s.start_time}–{s.end_time} · {s.is_available ? 'Available' : 'Unavailable'}</span><button className="text-red-600" onClick={()=>remove(s.id)}>মুছুন</button></div>)}
    </div>
  </div>;
}
