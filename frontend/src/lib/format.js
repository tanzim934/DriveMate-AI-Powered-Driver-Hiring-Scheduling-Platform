export const taka = (n) => '৳' + Number(n || 0).toLocaleString('en-IN');

export const SERVICE_LABEL = { hourly: 'ঘণ্টাভিত্তিক', one_way: 'একমুখী', round_trip: 'রাউন্ড-ট্রিপ' };
export const VEHICLE_LABEL = { sedan: 'Sedan', suv: 'SUV', microbus: 'Microbus', pickup: 'Pickup' };
export const STATUS_LABEL = {
  requested: 'অপেক্ষমাণ',
  accepted: 'নিশ্চিত',
  rejected: 'প্রত্যাখ্যাত',
  cancelled: 'বাতিল',
  completed: 'সম্পন্ন',
  pending: 'যাচাই চলছে',
  approved: 'অনুমোদিত',
};

export const fmtDate = (d) =>
  d ? new Date(d + 'T00:00:00').toLocaleDateString('bn-BD', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';

// "14:30" -> "2:30 PM"
export const fmtTime = (t) => {
  if (!t) return '—';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

export const homePath = (role) => ({ customer: '/customer', driver: '/driver', admin: '/admin' }[role] || '/');
