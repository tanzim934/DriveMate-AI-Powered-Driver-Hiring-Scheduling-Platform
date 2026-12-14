import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Spinner } from './ui.jsx';

function mergeMessages(current, incoming) {
  const byId = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => byId.set(message.id, message));
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

export default function BookingChat({ bookingId, initiallyOpen = false }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(initiallyOpen);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const lastId = useRef(0);
  const bottomRef = useRef(null);
  const polling = useRef(false);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;

    const refresh = async () => {
      if (polling.current) return;
      polling.current = true;
      try {
        const result = await api.bookingChat(bookingId, lastId.current);
        if (!active) return;
        if (result.messages.length) {
          lastId.current = Math.max(lastId.current, ...result.messages.map((message) => message.id));
          setMessages((current) => mergeMessages(current, result.messages));
        }
        setError('');
      } catch (err) {
        if (active) setError(err.message);
      } finally {
        polling.current = false;
        if (active) setLoading(false);
      }
    };

    setLoading(true);
    refresh();
    const timer = window.setInterval(refresh, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [bookingId, open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, open]);

  const send = async (event) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      const message = await api.sendBookingChat(bookingId, body);
      lastId.current = Math.max(lastId.current, message.id);
      setMessages((current) => mergeMessages(current, [message]));
      setDraft('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="mt-4 rounded-xl border border-slate-200">
      <button
        type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-brand-800 hover:bg-brand-50"
      >
        <span>💬 Customer–driver chat</span><span>{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="border-t border-slate-100 p-3">
          <div className="mb-3 max-h-64 min-h-24 space-y-2 overflow-y-auto rounded-lg bg-slate-50 p-3" aria-live="polite">
            {loading && messages.length === 0 ? <div className="grid h-16 place-items-center"><Spinner className="!border-brand-200 !border-t-brand-700" /></div>
              : messages.length === 0 ? <p className="py-4 text-center text-xs text-slate-400">কথা শুরু করুন—message এখানে দেখা যাবে।</p>
                : messages.map((message) => (
                  <div key={message.id} className={`flex ${message.is_mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${message.is_mine ? 'rounded-br-md bg-brand-700 text-white' : 'rounded-bl-md bg-white text-slate-700 shadow-sm'}`}>
                      <p className={`mb-0.5 text-[10px] ${message.is_mine ? 'text-brand-100' : 'text-slate-400'}`}>{message.is_mine ? 'আপনি' : message.sender}</p>
                      <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>
                      <time className={`mt-1 block text-right text-[10px] ${message.is_mine ? 'text-brand-100' : 'text-slate-400'}`}>
                        {new Date(message.created_at).toLocaleTimeString('bn-BD', { hour: 'numeric', minute: '2-digit' })}
                      </time>
                    </div>
                  </div>
                ))}
            <div ref={bottomRef} />
          </div>
          {error && <p role="alert" className="mb-2 text-xs text-red-600">{error}</p>}
          <form onSubmit={send} className="flex items-end gap-2">
            <textarea
              className="input min-h-10 resize-y !py-2" rows={1} maxLength={1000}
              placeholder={`Message ${user.role === 'driver' ? 'customer' : 'driver'}…`}
              value={draft} onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(event); } }}
            />
            <button type="submit" disabled={!draft.trim() || sending} className="btn-primary !px-3 !py-2" aria-label="মেসেজ পাঠান">
              {sending ? <Spinner /> : 'পাঠান'}
            </button>
          </form>
          <p className="mt-1 text-right text-[10px] text-slate-400">নতুন message দেখতে প্রায় ৪ সেকেন্ড লাগে</p>
        </div>
      )}
    </section>
  );
}
