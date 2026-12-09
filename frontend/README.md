# DriveMate Frontend — React + JavaScript + Tailwind

Django REST backend-এর সাথে connected, পূর্ণ interactive frontend। UI ডিজাইন DriveMate mockup অনুসারে।

## Pages
| Route | কাজ |
|---|---|
| `/` | Landing — AI text booking box (voice ও উদাহরণ বসানোর সুবিধা), সার্ভিস ধরন, ধাপসমূহ |
| `/login`, `/register` | অ্যাকাউন্ট (customer / driver) |
| `/customer` | নতুন বুকিং (AI বিশ্লেষণ → clarification → ড্রাইভার ম্যাচ → কনফার্ম), বুকিং ইতিহাস (বাতিল, রিভিউ), সেভ করা ড্রাইভার, প্রোফাইল |
| `/driver` | নতুন অনুরোধ (গ্রহণ/প্রত্যাখ্যান), চলমান ট্রিপ (সম্পন্ন), সব বুকিং, প্রোফাইল এডিট |
| `/admin` | Stats, ড্রাইভার approve/reject, availability CSV import (স্যাম্পল ডাউনলোডসহ) |

## Setup & Run Locally

```bash
cd frontend
npm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
npm run dev                 # http://localhost:5173
```

`.env`-এ `VITE_API_BASE` Django backend-এর ঠিকানা (ডিফল্ট `http://127.0.0.1:8000/api`) এবং ঐচ্ছিকভাবে `VITE_GOOGLE_MAPS_API_KEY` সেট করুন।

### Available Scripts
- `npm run dev` — Start Vite development server (`http://localhost:5173`)
- `npm run build` — Build production bundle into `dist/`
- `npm run preview` — Preview production build locally on port `5173`

## Backend-এ যা লাগবে

Django backend চালু থাকতে হবে (`python manage.py runserver`)। React dev server-এর origin Django-র CORS list-এ থাকতে হবে। `backend/.env`-এর `CORS_ALLOWED_ORIGINS`-এ যোগ করুন:

```env
CORS_ALLOWED_ORIGINS=http://127.0.0.1:5500,http://localhost:5500,http://127.0.0.1:3000,http://localhost:3000,http://localhost:5173,http://127.0.0.1:5173
```

Backend বদলালে restart করুন।

## Demo অ্যাকাউন্ট (`seed_demo` চালানোর পরে, password `1234`)
`customer1` (কাস্টমার) · `rahim`, `karim`, `selim` (অনুমোদিত ড্রাইভার) · `jamal`, `nasir` (pending) · `admin`

## Production build
```bash
npm run build      # dist/ তৈরি হবে
npm run preview
```
Deploy-এর সময় `VITE_API_BASE`-এ live backend URL দিন এবং backend-এর CORS-এ frontend domain যোগ করুন।

## Notes
- Token `localStorage`-এ থাকে; 401 পেলে স্বয়ংক্রিয়ভাবে লগআউট হয়।
- ভাড়া সবসময় backend হিসাব করে; frontend শুধু দেখায়।
- Voice input Chrome/Edge-এ কাজ করে (Web Speech API)।
- Map প্রিভিউ একটি সরল ভিজ্যুয়াল; প্রকৃত দূরত্ব/সময় গণনা করে না।
- Landing পেজের সংখ্যাভিত্তিক দাবি (যেমন "৫০,০০০+ ডাউনলোড") ইচ্ছাকৃতভাবে বাদ দেওয়া হয়েছে — প্রকৃত ডেটা যোগ হলে যোগ করুন।
