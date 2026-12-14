import { STATUS_LABEL } from '../lib/format.js';

const FLOW = ['requested', 'accepted', 'completed'];
const TERMINAL = ['rejected', 'cancelled'];

function timeLabel(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export default function BookingTimeline({ booking }) {
  const events = booking.timeline || [];
  const terminal = TERMINAL.includes(booking.status);
  const statuses = terminal ? events.map((event) => event.status) : FLOW;
  const eventByStatus = new Map(events.map((event) => [event.status, event]));

  return (
    <section className="mt-4 rounded-xl bg-slate-50 p-4" aria-label="বুকিং স্ট্যাটাস timeline">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-700">Trip status timeline</h3>
        <span className="text-[11px] font-medium text-slate-400">Live update · ৫ সেকেন্ডে</span>
      </div>
      <ol className="space-y-3">
        {statuses.map((status, index) => {
          const event = eventByStatus.get(status);
          const complete = Boolean(event);
          const current = status === booking.status;
          const failed = TERMINAL.includes(status);
          return (
            <li key={`${status}-${index}`} className="flex items-start gap-3">
              <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
                failed ? 'bg-red-100 text-red-700' : complete ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'
              }`}>
                {failed ? '!' : complete ? '✓' : index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm ${current ? 'font-bold text-slate-800' : complete ? 'text-slate-700' : 'text-slate-400'}`}>
                  {STATUS_LABEL[status] || status}
                  {!complete && <span className="ml-2 text-xs">অপেক্ষায়</span>}
                  {current && !failed && <span className="ml-2 text-xs font-semibold text-emerald-700">বর্তমান</span>}
                </span>
                {event && <time className="mt-0.5 block text-xs text-slate-400">{timeLabel(event.created_at)}</time>}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
