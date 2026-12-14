// Django REST API client। সব request এখান দিয়ে যায়।
const BASE = (import.meta.env.VITE_API_BASE || 'http://127.0.0.1:8000/api').replace(/\/$/, '');
const ORIGIN = BASE.replace(/\/api$/, '');
const TOKEN_KEY = 'dm_token';

// backend-এর relative media path (যেমন /media/...) কে পূর্ণ URL বানায়
export const mediaUrl = (path) => (path ? ORIGIN + path : null);

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(message, status, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export async function request(path, { method = 'GET', body, form, auth = true } = {}) {
  const headers = {};
  const token = tokenStore.get();
  if (auth && token) headers.Authorization = `Token ${token}`;

  let payload;
  if (form) {
    payload = form; // FormData হলে browser নিজেই Content-Type সেট করে
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: payload });
  } catch {
    throw new ApiError('সার্ভারের সাথে যোগাযোগ করা যাচ্ছে না। Backend চালু আছে কিনা দেখুন।', 0);
  }

  let data = null;
  if (res.status !== 204) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }

  if (res.status === 401 && auth) {
    tokenStore.clear();
    window.dispatchEvent(new Event('dm:logout'));
  }
  if (!res.ok) {
    throw new ApiError((data && data.message) || `কিছু একটা সমস্যা হয়েছে (${res.status})`, res.status, data && data.errors);
  }
  return data;
}

export async function downloadPrivateFile(path) {
  const token = tokenStore.get();
  const res = await fetch(BASE + path, { headers: token ? { Authorization: `Token ${token}` } : {} });
  if (!res.ok) throw new ApiError('ফাইল ডাউনলোড করা যায়নি', res.status);
  return res.blob();
}

const qs = (params) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const str = s.toString();
  return str ? `?${str}` : '';
};

export const api = {
  // auth
  login: (username, password, portalRole) => request('/auth/login/', {
    method: 'POST',
    body: { username, password, ...(portalRole ? { portal_role: portalRole } : {}) },
    auth: false,
  }),
  register: (payload) => request('/auth/register/', { method: 'POST', body: payload, auth: false }),
  logout: () => request('/auth/logout/', { method: 'POST' }),
  me: () => request('/auth/me/'),
  updateMe: (body) => request('/auth/me/', { method: 'PATCH', body }),
  changePassword: (body) => request('/auth/password/', { method: 'POST', body }),
  uploadProfilePhoto: (file) => {
    const form = new FormData();
    form.append('photo', file);
    return request('/auth/me/photo/', { method: 'POST', form });
  },

  // AI
  interpret: (message, previous) =>
    request('/ai/interpret/', { method: 'POST', body: previous ? { message, previous } : { message } }),

  // drivers (customer)
  match: (body) => request('/drivers/match/', { method: 'POST', body }),

  // route estimate (Google Maps / OSRM)
  routeEstimate: (pickup, destination, pickupPoint, destinationPoint) => request(`/routes/estimate/${qs({
    pickup, destination,
    pickup_lat: pickupPoint?.lat, pickup_lng: pickupPoint?.lng,
    destination_lat: destinationPoint?.lat, destination_lng: destinationPoint?.lng,
  })}`),

  // bookings
  bookings: (status) => request(`/bookings/${qs({ status })}`),
  createBooking: (body) => request('/bookings/', { method: 'POST', body }),
  bookingAction: (id, action) => request(`/bookings/${id}/${action}/`, { method: 'POST' }),
  bookingChat: (id, afterId = 0) => request(`/bookings/${id}/chat/${afterId ? `?after_id=${afterId}` : ''}`),
  sendBookingChat: (id, body) => request(`/bookings/${id}/chat/`, { method: 'POST', body: { body } }),
  driverAvailabilityCalendar: (id, date) => request(`/drivers/${id}/availability-calendar/?date=${encodeURIComponent(date)}`),
  notifications: () => request('/notifications/'),
  readNotification: (id) => request(`/notifications/${id}/read/`, { method: 'POST' }),
  readAllNotifications: () => request('/notifications/read-all/', { method: 'POST' }),
  review: (id, body) => request(`/bookings/${id}/review/`, { method: 'POST', body }),

  // driver
  driverMe: () => request('/drivers/me/'),
  driverEarnings: () => request('/drivers/me/earnings/'),
  updateDriverMe: (body) => request('/drivers/me/', { method: 'PATCH', body }),
  uploadDriverPhoto: (file) => {
    const form = new FormData();
    form.append('photo', file);
    return request('/drivers/me/photo/', { method: 'POST', form });
  },
  availability: () => request('/drivers/me/availability/'),
  addAvailability: (body) => request('/drivers/me/availability/', { method: 'POST', body }),
  deleteAvailability: (id) => request(`/drivers/me/availability/${id}/`, { method: 'DELETE' }),
  uploadLicenseDocument: (file) => {
    const form = new FormData();
    form.append('document', file);
    return request('/drivers/me/license-document/', { method: 'POST', form });
  },

  // admin
  adminStats: () => request('/admin/stats/'),
  adminDrivers: (status) => request(`/admin/drivers/${qs({ status })}`),
  adminDriverProfile: (id) => request(`/admin/drivers/${id}/profile/`),
  driverDecision: (id, status) => request(`/admin/drivers/${id}/decision/`, { method: 'POST', body: { status } }),
  importAvailability: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/admin/availability/import/', { method: 'POST', form });
  },
  auditEvents: () => request('/admin/audit/'),
  licenseDocument: (id) => downloadPrivateFile(`/admin/drivers/${id}/license-document/`),
  updatePayment: (id, body) => request(`/bookings/${id}/payment/`, { method: 'POST', body }),
};
