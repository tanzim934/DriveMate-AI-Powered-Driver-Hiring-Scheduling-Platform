import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useVoice } from '../../lib/useVoice.js';
import { useSavedDrivers } from '../../lib/useSavedDrivers.js';
import { SERVICE_LABEL, VEHICLE_LABEL, fmtDate, fmtTime, taka } from '../../lib/format.js';
import Modal from '../../components/Modal.jsx';
import DriverCard from '../../components/DriverCard.jsx';
import BookingTimeline from '../../components/BookingTimeline.jsx';
import BookingChat from '../../components/BookingChat.jsx';
import DriverAvailabilityPreview from '../../components/DriverAvailabilityPreview.jsx';
import RouteMap, { loadGoogleMaps } from '../../components/RouteMap.jsx';
import { Avatar, Empty, Field, Spinner, Stars, StatusBadge } from '../../components/ui.jsx';
import { mediaUrl } from '../../lib/api.js';

const BOOK_FIELDS = ['service_type', 'vehicle_category', 'pickup_location', 'destination', 'date', 'start_time', 'end_time', 'return_time'];
const MISSING_LABEL = {
  service_type: 'ট্রিপের ধরন',
  vehicle_category: 'গাড়ির ধরন',
  pickup_location: 'পিকআপ',
  destination: 'গন্তব্য',
  date: 'তারিখ',
  start_time: 'শুরুর সময়',
  end_time: 'শেষের সময়',
  return_time: 'ফেরার সময়',
};
const PREFS = [
  ['cheap', '💰 সাশ্রয়ী'],
  ['experienced', '🎖️ অভিজ্ঞ'],
  ['high_rating', '⭐ উচ্চ রেটিং'],
];
const QUICK = [
  { label: '⏱ ঘণ্টাভিত্তিক', hint: 'আজকে বিকাল ৪টা থেকে ২ ঘণ্টার জন্য গাড়ি লাগবে, ' },
  { label: '→ একমুখী', hint: 'কাল সকাল ৯টায় Mirpur থেকে Gulshan যাবো, ' },
  { label: '⇄ রাউন্ড-ট্রিপ', hint: 'শুক্রবার সকাল ১০টায় DIU থেকে Savar যাবো আর বিকাল ৫টায় ফিরবো, ' },
];
const TABS = [
  ['book', 'নতুন বুকিং', '🚗'],
  ['history', 'বুকিং ইতিহাস', '🧾'],
  ['saved', 'সেভ করা ড্রাইভার', '❤️'],
  ['profile', 'প্রোফাইল', '👤'],
];

// null/undefined/'' বাদ দিই, যাতে backend-এর optional field-গুলো ঠিকভাবে ধরা পড়ে
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''));
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

export default function CustomerDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState('book');
  const [searchParams, setSearchParams] = useSearchParams();
  const [chatBookingId, setChatBookingId] = useState(null);

  useEffect(() => {
    const bookingId = searchParams.get('chat');
    if (!bookingId) return;
    setChatBookingId(bookingId);
    setTab('history');
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);

  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[220px_1fr]">
      <aside className="card h-fit p-3 lg:sticky lg:top-24">
        <div className="mb-3 flex items-center gap-3 rounded-xl bg-brand-50 p-3">
          <div className="grid h-10 w-10 place-items-center rounded-full bg-brand-700 font-bold text-white">
            {user.username[0]?.toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">স্বাগতম</p>
            <p className="truncate font-semibold">{user.username}</p>
          </div>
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
      </aside>

      <section className="min-w-0">
        {tab === 'book' && <BookTab onBooked={() => setTab('history')} />}
        {tab === 'history' && <HistoryTab chatBookingId={chatBookingId} />}
        {tab === 'saved' && <SavedTab onBookNew={() => setTab('book')} />}
        {tab === 'profile' && <ProfileTab />}
      </section>
    </div>
  );
}

/* ======================= নতুন বুকিং ======================= */
function BookTab({ onBooked }) {
  const toast = useToast();
  const { isSaved, toggle } = useSavedDrivers();
  const [input, setInput] = useState(() => sessionStorage.getItem('dm_pending_message') || '');
  const [parsed, setParsed] = useState(null); // AI-র সর্বশেষ ফলাফল
  const [routePoints, setRoutePoints] = useState({ pickup: null, destination: null });
  const [interpreting, setInterpreting] = useState(false);
  const [prefs, setPrefs] = useState([]);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState(null); // match response
  const [chosen, setChosen] = useState(null); // confirm modal-এর ড্রাইভার
  const [calendarDriver, setCalendarDriver] = useState(null);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState('');

  const appendText = useCallback((t) => setInput((prev) => (prev ? `${prev} ${t}` : t)), []);
  const voice = useVoice(appendText);

  // landing থেকে আসা বার্তা একবারই ব্যবহার হবে
  useEffect(() => {
    sessionStorage.removeItem('dm_pending_message');
  }, []);

  const needsAnswer = !!parsed && parsed.missing_fields.length > 0;
  const ready = !!parsed && !needsAnswer;
  const routeCoordinates = () => clean({
    pickup_lat: routePoints.pickup?.lat,
    pickup_lng: routePoints.pickup?.lng,
    destination_lat: routePoints.destination?.lat,
    destination_lng: routePoints.destination?.lng,
  });

  const reset = () => {
    setParsed(null);
    setRoutePoints({ pickup: null, destination: null });
    setResults(null);
    setPrefs([]);
    setInput('');
    setError('');
  };

  // বার্তা বিশ্লেষণ (প্রথমবার বা clarification উত্তরের জন্য)
  const understand = async (e) => {
    e?.preventDefault();
    const msg = input.trim();
    if (!msg) return;
    setInterpreting(true);
    setError('');
    setResults(null);
    try {
      const previous = parsed ? clean(pick(parsed, [...BOOK_FIELDS, 'preferences'])) : undefined;
      const r = await api.interpret(msg, previous);
      setParsed(r);
      setRoutePoints({ pickup: null, destination: null });
      setInput('');
      if (r.preferences?.length) setPrefs(r.preferences);
    } catch (err) {
      setError(err.message);
    } finally {
      setInterpreting(false);
    }
  };

  const search = async () => {
    setSearching(true);
    setError('');
    try {
      const res = await api.match({ ...clean(pick(parsed, BOOK_FIELDS)), ...routeCoordinates(), preferences: prefs });
      setResults(res);
      if (!res.count) toast('এই সময়ে কোনো ড্রাইভার খালি নেই। সময় বা গাড়ির ধরন বদলে দেখুন।', 'error');
    } catch (err) {
      setError(err.message);
    } finally {
      setSearching(false);
    }
  };

  const confirmBooking = async () => {
    if (!chosen || !results) return;
    setBooking(true);
    try {
      await api.createBooking({
        ...clean(pick(parsed, BOOK_FIELDS)),
        ...routeCoordinates(),
        end_time: results.end_time,
        driver_id: chosen.id,
      });
      toast('বুকিং রিকোয়েস্ট পাঠানো হয়েছে! ড্রাইভারের নিশ্চিতকরণের অপেক্ষায়।', 'success');
      setChosen(null);
      reset();
      onBooked();
    } catch (err) {
      toast(err.message, 'error');
      if (err.status === 409) {
        // কেউ আগে বুক করে ফেলেছে — ফলাফল আবার খুঁজি
        setChosen(null);
        search();
      }
    } finally {
      setBooking(false);
    }
  };

  const summary = parsed && [
    ['ধরন', SERVICE_LABEL[parsed.service_type]],
    ['পিকআপ', parsed.pickup_location],
    ['গন্তব্য', parsed.destination],
    ['তারিখ', fmtDate(parsed.date)],
    [
      'সময়',
      parsed.service_type === 'round_trip'
      ? `${fmtTime(parsed.start_time)} · ফিরতি যাত্রা ${fmtTime(parsed.return_time)} · শেষ সময় দূরত্ব থেকে হিসাব হবে`
        : `${fmtTime(parsed.start_time)}${parsed.end_time ? ` – ${fmtTime(parsed.end_time)}` : ''}`,
    ],
    ['গাড়ি', VEHICLE_LABEL[parsed.vehicle_category]],
  ];

  return (
    <div className="space-y-6">
      {/* ----- ধাপ ১: রুট বর্ণনা ----- */}
      {!ready && (
        <div className="card p-6">
          <h2 className="text-xl font-bold text-brand-800">
            {needsAnswer ? 'আর একটু তথ্য দিন' : 'আপনার রুট বলুন'}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {needsAnswer
              ? 'নিচের প্রশ্নের উত্তর লিখুন বা বলুন।'
              : 'যেমন: “আজকে দুপুর ৩টায় DIU থেকে সাভার যাবো, আবার সন্ধ্যা ৬টায় ব্যাক করবো”'}
          </p>

          {needsAnswer && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <p className="font-semibold">🤖 {parsed.clarification_question || 'আর কিছু তথ্য দরকার'}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {parsed.missing_fields.map((f) => (
                  <span key={f} className="badge bg-amber-100 text-amber-800">
                    {f === 'end_time' && parsed.service_type === 'round_trip'
                      ? 'ফেরার পর পৌঁছানোর সময়'
                      : MISSING_LABEL[f] || f}
                  </span>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={understand} className="mt-4 space-y-3">
            <div className="relative">
              <textarea
                className="input min-h-[104px] resize-none pr-14"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                maxLength={1000}
                placeholder={needsAnswer ? 'উত্তর লিখুন…' : 'এখানে লিখুন…'}
              />
              <button
                type="button"
                onClick={voice.toggle}
                disabled={!voice.supported}
                title={voice.supported ? 'ভয়েসে বলুন' : 'এই browser-এ voice নেই'}
                className={`absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full text-sm transition ${
                  voice.listening ? 'animate-pulse bg-red-500 text-white' : 'bg-brand-50 text-brand-700 hover:bg-brand-100'
                } disabled:opacity-40`}
              >
                🎙️
              </button>
            </div>

            {!parsed && (
              <div className="flex flex-wrap gap-2">
                {QUICK.map((q) => (
                  <button key={q.label} type="button" className="chip" onClick={() => setInput(q.hint)}>
                    {q.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={!input.trim() || interpreting} className="btn-primary">
                {interpreting && <Spinner />}
                {needsAnswer ? 'উত্তর পাঠান' : 'বিশ্লেষণ করুন'}
              </button>
              {parsed && (
                <button type="button" onClick={reset} className="btn-ghost">
                  নতুন করে শুরু
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}

      {/* ----- ধাপ ২: বিশ্লেষিত তথ্য + পছন্দ ----- */}
      {parsed && (
        <div className="card space-y-5 p-6">
          {parsed.warning && (
            <p className="rounded-xl bg-orange-50 px-4 py-2.5 text-sm text-orange-700">⚠️ {parsed.warning}</p>
          )}
          <p className="text-xs text-slate-500">পিকআপ ও গন্তব্যের ঘরে বাড়ি/রোডসহ পুরো ঠিকানা লিখতে বা ঠিক করতে পারবেন।</p>

          <div className="grid gap-3 sm:grid-cols-2">
            {summary.map(([label, value]) => {
              const locationField = label === 'পিকআপ' ? 'pickup_location' : label === 'গন্তব্য' ? 'destination' : null;
              return (
              <div key={label} className="rounded-xl bg-slate-50 px-4 py-3">
                <p className="text-xs text-slate-500">{label}</p>
                {locationField ? (
                  <LocationPickerField
                    value={parsed[locationField] || ''}
                    onChange={(next) => {
                      setRoutePoints((points) => ({ ...points, [locationField === 'pickup_location' ? 'pickup' : 'destination']: null }));
                      setParsed((current) => ({
                        ...current,
                        [locationField]: next,
                        missing_fields: next
                          ? current.missing_fields.filter((field) => field !== locationField)
                          : [...new Set([...current.missing_fields, locationField])],
                      }));
                    }}
                    onSelect={(place) => {
                      const pointKey = locationField === 'pickup_location' ? 'pickup' : 'destination';
                      setRoutePoints((points) => ({ ...points, [pointKey]: { lat: place.lat, lng: place.lng } }));
                      setParsed((current) => ({
                        ...current,
                        [locationField]: place.name,
                        missing_fields: current.missing_fields.filter((field) => field !== locationField),
                      }));
                    }}
                  />
                ) : <p className="font-semibold text-slate-800">{value || '—'}</p>}
              </div>
              );
            })}
          </div>

          <RouteMap from={parsed.pickup_location} to={parsed.destination} fromCoords={routePoints.pickup} toCoords={routePoints.destination} />

          {ready && (
            <>
              <div>
                <p className="mb-2 text-sm font-medium text-slate-600">পছন্দ (ঐচ্ছিক)</p>
                <div className="flex flex-wrap gap-2">
                  {PREFS.map(([key, label]) => {
                    const on = prefs.includes(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPrefs((p) => (on ? p.filter((x) => x !== key) : [...p, key]))}
                        className={`chip ${on ? '!border-brand-600 !bg-brand-50 !text-brand-700' : ''}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <button type="button" onClick={search} disabled={searching} className="btn-primary w-full">
                {searching && <Spinner />} ড্রাইভার খুঁজুন
              </button>
            </>
          )}
        </div>
      )}

      {/* ----- ধাপ ৩: ফলাফল ----- */}
      {results && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-slate-800">{results.count} জন ড্রাইভার পাওয়া গেছে</h3>
            <span className="text-sm text-slate-500">শেষ সময়: {fmtTime(results.end_time)}</span>
          </div>
          {results.count === 0 ? (
            <Empty icon="😔" title="এই সময়ে ড্রাইভার পাওয়া যায়নি">
              অন্য সময় বা অন্য গাড়ির ধরন দিয়ে আবার চেষ্টা করুন।
            </Empty>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {results.drivers.map((d, i) => (
                <DriverCard
                  key={d.id}
                  driver={d}
                  recommended={i === 0}
                  saved={isSaved(d.id)}
                  onSave={() => toggle(d)}
                  onBook={() => setChosen(d)}
                  onAvailability={() => setCalendarDriver(d)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* ----- বুকিং নিশ্চিতকরণ ----- */}
      <Modal
        open={!!chosen}
        onClose={() => !booking && setChosen(null)}
        title="বুকিং নিশ্চিত করুন"
        footer={
          <div className="flex gap-3">
            <button className="btn-ghost flex-1" onClick={() => setChosen(null)} disabled={booking}>
              বাতিল
            </button>
            <button className="btn-primary flex-1" onClick={confirmBooking} disabled={booking}>
              {booking && <Spinner />} নিশ্চিত করুন
            </button>
          </div>
        }
      >
        {chosen && parsed && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-brand-800">{SERVICE_LABEL[parsed.service_type]}</span>
              <span className="text-slate-500">{fmtDate(parsed.date)}</span>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="font-semibold">
                {parsed.pickup_location} → {parsed.destination || '—'}
              </p>
              <p className="mt-1 text-slate-500">
                {fmtTime(parsed.start_time)} – {fmtTime(results?.end_time)}
                {parsed.service_type === 'round_trip' && ` · ফিরতি যাত্রা ${fmtTime(parsed.return_time)}`}
              </p>
              <p className="mt-2 text-slate-600">ড্রাইভার: {chosen.username}</p>
            </div>

            <div className="space-y-2">
              {chosen.quote.items.map((it) => (
                <div key={it.label} className="flex justify-between text-slate-600">
                  <span>{it.label}</span>
                  <span>{typeof it.value === 'number' ? taka(it.value) : it.value}</span>
                </div>
              ))}
              <div className="flex justify-between border-t border-dashed pt-3 text-base font-bold text-brand-800">
                <span>মোট ভাড়া</span>
                <span>{taka(chosen.quote.total)}</span>
              </div>
            </div>
            <p className="text-xs text-slate-400">ভাড়া সার্ভার হিসাব করে। ড্রাইভার নিশ্চিত করলে বুকিং কার্যকর হবে।</p>
          </div>
        )}
      </Modal>

      <Modal
        open={!!calendarDriver}
        onClose={() => setCalendarDriver(null)}
        title="ড্রাইভারের খালি সময়"
        footer={<button className="btn-primary w-full" onClick={() => setCalendarDriver(null)}>বন্ধ করুন</button>}
      >
        {calendarDriver && parsed && <DriverAvailabilityPreview driver={calendarDriver} date={parsed.date} />}
      </Modal>
    </div>
  );
}

function LocationPickerField({ value, onChange, onSelect }) {
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sessionToken = useRef(null);
  const googleKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

  const findPlaces = async () => {
    if (value.trim().length < 3) {
      setError('কমপক্ষে ৩ অক্ষরের ঠিকানা লিখুন।');
      setResults([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (!googleKey) throw new Error('Google Maps/Places API key সেট করা নেই; পুরো ঠিকানা লিখে সরাসরি বুকিং request দিতে পারবেন।');
      const maps = await loadGoogleMaps(googleKey);
      const { AutocompleteSuggestion, AutocompleteSessionToken } = await maps.importLibrary('places');
      sessionToken.current ||= new AutocompleteSessionToken();
      const response = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: value.trim(),
        includedRegionCodes: ['bd'],
        sessionToken: sessionToken.current,
      });
      const places = (response.suggestions || []).flatMap((item) => item.placePrediction ? [{
        prediction: item.placePrediction,
        name: item.placePrediction.text.toString(),
      }] : []);
      setResults(places);
      if (!places.length) setError('বাংলাদেশে এই ঠিকানা পাওয়া যায়নি। আরও নির্দিষ্ট করে লিখুন।');
    } catch (err) {
      setResults([]);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const choosePlace = async (result) => {
    setLoading(true);
    setError('');
    try {
      const place = result.prediction.toPlace();
      await place.fetchFields({ fields: ['formattedAddress', 'location'] });
      const location = place.location;
      if (!location) throw new Error('এই স্থানের map location পাওয়া যায়নি।');
      onSelect({
        name: (place.formattedAddress || result.name).slice(0, 255),
        lat: typeof location.lat === 'function' ? location.lat() : location.lat,
        lng: typeof location.lng === 'function' ? location.lng() : location.lng,
      });
      sessionToken.current = null;
      setResults([]);
    } catch (err) {
      setError(err.message || 'এই স্থানটি নির্বাচন করা যায়নি।');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-1">
      <div className="flex gap-2">
        <input
          className="min-w-0 flex-1 bg-transparent font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
          value={value}
          maxLength={255}
          placeholder="বাংলাদেশের যেকোনো ঠিকানা লিখুন"
          onChange={(event) => { onChange(event.target.value); setResults([]); setError(''); }}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); findPlaces(); } }}
        />
        <button type="button" className="btn-ghost !px-2 !py-1 text-xs" onClick={findPlaces} disabled={loading || value.trim().length < 3 || !googleKey} title={!googleKey ? 'Google Maps API key সেট করুন' : 'বাংলাদেশে ঠিকানা খুঁজুন'}>
          {loading ? <Spinner /> : 'খুঁজুন'}
        </button>
      </div>
      {results.length > 0 && (
        <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1">
            {results.map((place, index) => (
            <button key={`${place.name}-${index}`} type="button"
              className="block w-full rounded-md px-2 py-1.5 text-left text-xs text-slate-700 hover:bg-brand-50"
              onClick={() => choosePlace(place)}>
              📍 {place.name}
            </button>
          ))}
        </div>
      )}
      {error && <p className="mt-1 text-xs text-amber-700">{error}</p>}
      {!googleKey && <p className="mt-1 text-[11px] text-slate-400">ঠিকানা লিখে বুকিং করা যাবে; map থেকে place select করতে Google Maps key লাগবে।</p>}
    </div>
  );
}

/* ======================= বুকিং ইতিহাস ======================= */
const FILTERS = [
  ['', 'সব'],
  ['requested', 'অপেক্ষমাণ'],
  ['accepted', 'নিশ্চিত'],
  ['completed', 'সম্পন্ন'],
  ['cancelled', 'বাতিল'],
];

function HistoryTab({ chatBookingId }) {
  const toast = useToast();
  const [status, setStatus] = useState('');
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
    setItems(null);
    load();
    const timer = window.setInterval(() => load(true), 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (items === null || !chatBookingId) return;
    document.getElementById(`booking-${chatBookingId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [items, chatBookingId]);

  const cancel = async (id) => {
    setBusyId(id);
    try {
      await api.bookingAction(id, 'cancel');
      toast('বুকিং বাতিল করা হয়েছে', 'success');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const review = async (id, body) => {
    setBusyId(id);
    try {
      await api.review(id, body);
      toast('রিভিউ দেওয়ার জন্য ধন্যবাদ! ⭐', 'success');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const payment = async (id, body) => {
    setBusyId(id);
    try { await api.updatePayment(id, body); toast('Payment status আপডেট হয়েছে', 'success'); await load(); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusyId(null); }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-brand-800">বুকিং ইতিহাস</h2>
        <button onClick={load} className="btn-ghost !py-1.5 text-sm">
          🔄 রিফ্রেশ
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([key, label]) => (
          <button
            key={key || 'all'}
            onClick={() => setStatus(key)}
            className={`chip ${status === key ? '!border-brand-600 !bg-brand-700 !text-white' : ''}`}
          >
            {label}
          </button>
        ))}
      </div>

      {items === null ? (
        <div className="grid place-items-center py-16">
          <Spinner className="!h-8 !w-8 !border-brand-200 !border-t-brand-700" />
        </div>
      ) : items.length === 0 ? (
        <Empty icon="🧾" title="কোনো বুকিং নেই">
          নতুন বুকিং করতে “নতুন বুকিং” ট্যাবে যান।
        </Empty>
      ) : (
        <div className="space-y-4">
          {items.map((b) => (
            <BookingCard key={b.id} b={b} initiallyOpenChat={String(b.id) === chatBookingId} busy={busyId === b.id} onCancel={() => cancel(b.id)} onReview={(body) => review(b.id, body)} onPayment={(body) => payment(b.id, body)} />
          ))}
        </div>
      )}
    </div>
  );
}

function BookingCard({ b, busy, onCancel, onReview, onPayment, initiallyOpenChat = false }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [open, setOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const canCancel = b.status === 'requested' || b.status === 'accepted';
  const canReview = b.status === 'completed' && !b.review;

  return (
    <div id={`booking-${b.id}`} className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-bold text-slate-800">
            {b.pickup_location} → {b.destination || '—'}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {SERVICE_LABEL[b.service_type]} · {b.driver_name} · {VEHICLE_LABEL[b.vehicle_category]}
          </p>
        </div>
        <StatusBadge status={b.status} />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm">
        <p className="text-slate-600">
          📅 {fmtDate(b.date)} · {fmtTime(b.start_time)}
        </p>
        <p className="font-bold text-brand-800">{taka(b.total_fare)}</p>
      </div>

      <BookingTimeline booking={b} />
      <BookingChat bookingId={b.id} initiallyOpen={initiallyOpenChat} />

      <button
        type="button" onClick={() => setDetailsOpen((value) => !value)} aria-expanded={detailsOpen}
        className="mt-4 flex w-full items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-left text-sm font-semibold text-brand-800 hover:bg-brand-50"
      >
        <span>Trip details · fare · route · payment · review</span><span>{detailsOpen ? '−' : '+'}</span>
      </button>
      {detailsOpen && (
        <div className="mt-3 space-y-4 rounded-xl bg-slate-50 p-4">
          <div>
            <h3 className="mb-2 text-sm font-bold text-slate-700">ভাড়ার বিস্তারিত</h3>
            {(b.fare_breakdown || []).map((item, index) => (
              <div key={`${item.label}-${index}`} className="flex justify-between gap-3 py-1.5 text-sm text-slate-600">
                <span>{item.label}</span><span>{typeof item.value === 'number' ? taka(item.value) : item.value}</span>
              </div>
            ))}
            <div className="mt-1 flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-brand-800"><span>মোট</span><span>{taka(b.total_fare)}</span></div>
          </div>
          {b.destination && (
            <div>
              <h3 className="mb-2 text-sm font-bold text-slate-700">Route</h3>
              <RouteMap
                from={b.pickup_location} to={b.destination}
                fromCoords={b.pickup_lat != null && b.pickup_lng != null ? { lat: b.pickup_lat, lng: b.pickup_lng } : null}
                toCoords={b.destination_lat != null && b.destination_lng != null ? { lat: b.destination_lat, lng: b.destination_lng } : null}
              />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-white p-3 text-sm"><span className="block text-xs text-slate-500">Payment</span><b>{b.payment ? `${b.payment.status === 'paid' ? 'পরিশোধিত' : 'বাকি'} · ${b.payment.method}` : 'Trip complete হলে payment info দেখা যাবে'}</b></div>
            <div className="rounded-lg bg-white p-3 text-sm"><span className="block text-xs text-slate-500">Review</span><b>{b.review ? `${b.review.rating}/5${b.review.comment ? ` · ${b.review.comment}` : ''}` : b.status === 'completed' ? 'এখনো review দেওয়া হয়নি' : 'Trip complete হলে review দেওয়া যাবে'}</b></div>
          </div>
        </div>
      )}

      {b.status === 'completed' && b.payment && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-4 text-sm">
          <span className="font-semibold">Payment: {b.payment.status === 'paid' ? 'পরিশোধিত' : 'বাকি'} · {b.payment.method === 'pay_later' ? 'Pay later' : 'Cash'}</span>
          <select className="input w-auto !py-1.5" value={b.payment.method} disabled={busy} onChange={e => onPayment({method:e.target.value,paid:b.payment.status==='paid'})}>
            <option value="cash">Cash</option><option value="pay_later">Pay later</option>
          </select>
          <button className="btn-ghost !py-1.5 text-xs" disabled={busy} onClick={() => onPayment({method:b.payment.method,paid:b.payment.status!=='paid'})}>
            {b.payment.status === 'paid' ? 'বাকি দেখান' : 'পরিশোধিত দেখান'}
          </button>
        </div>
      )}

      {b.review && (
        <p className="mt-3 text-sm text-slate-600">
          আপনার রিভিউ: <Stars value={b.review.rating} /> {b.review.comment && `— ${b.review.comment}`}
        </p>
      )}

      {(canCancel || canReview) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {canCancel && (
            <button onClick={onCancel} disabled={busy} className="btn-danger !py-2 text-sm">
              {busy && <Spinner />} বাতিল করুন
            </button>
          )}
          {canReview && (
            <button onClick={() => setOpen((o) => !o)} className="btn-ghost !py-2 text-sm">
              ⭐ রিভিউ দিন
            </button>
          )}
        </div>
      )}

      {open && canReview && (
        <div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4">
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                className={`text-2xl ${n <= rating ? 'text-amber-400' : 'text-slate-300'}`}
                aria-label={`${n} তারকা`}
              >
                ★
              </button>
            ))}
          </div>
          <textarea
            className="input resize-none"
            rows={2}
            maxLength={500}
            placeholder="মন্তব্য (ঐচ্ছিক)"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <button
            disabled={busy}
            onClick={() => {
              onReview({ rating, comment });
              setOpen(false);
            }}
            className="btn-primary !py-2 text-sm"
          >
            জমা দিন
          </button>
        </div>
      )}
    </div>
  );
}

/* ======================= সেভ করা ড্রাইভার ======================= */
function SavedTab({ onBookNew }) {
  const { saved, toggle } = useSavedDrivers();

  if (saved.length === 0) {
    return (
      <Empty icon="❤️" title="কোনো ড্রাইভার সেভ করা নেই">
        <button onClick={onBookNew} className="btn-ghost mt-3 !py-1.5">
          ড্রাইভার খুঁজতে যান
        </button>
      </Empty>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-brand-800">সেভ করা ড্রাইভার</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {saved.map((d) => (
          <div key={d.id} className="card flex items-center justify-between gap-3 p-5">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar src={mediaUrl(d.photo)} name={d.username} className="h-12 w-12 rounded-xl text-base" />
            <div className="min-w-0">
              <p className="truncate font-bold">{d.username}</p>
              <p className="text-sm">
                <Stars value={d.rating} />
              </p>
              <p className="mt-1 truncate text-xs text-slate-500">
                {d.vehicles.map((v) => VEHICLE_LABEL[v] || v).join(', ')} · {d.areas.slice(0, 3).join(', ')}
              </p>
              <p className="mt-1 text-sm font-semibold text-brand-800">{taka(d.rates?.hourly)} / ঘণ্টা</p>
            </div>
            </div>
            <button onClick={() => toggle(d)} className="btn-ghost !py-1.5 text-sm text-red-500">
              সরান
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ======================= প্রোফাইল ======================= */
function ProfileTab() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const rows = [
    ['ইউজারনেম', user.username],
    ['ইমেইল', user.email || '—'],
    ['ফোন', user.phone || '—'],
    ['ভূমিকা', 'কাস্টমার'],
  ];

  return (
    <div className="card max-w-xl space-y-5 p-6">
      <h2 className="text-xl font-bold text-brand-800">আমার প্রোফাইল</h2>
      <dl className="divide-y divide-slate-100">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between py-3 text-sm">
            <dt className="text-slate-500">{k}</dt>
            <dd className="font-medium text-slate-800">{v}</dd>
          </div>
        ))}
      </dl>
      <Field label="">
        <button onClick={handleLogout} className="btn-danger w-full">
          লগআউট
        </button>
      </Field>
    </div>
  );
}
