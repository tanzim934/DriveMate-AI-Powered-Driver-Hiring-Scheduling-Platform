# DriveMate

**AI-assisted driver hiring and trip scheduling**

DriveMate is a web platform for customers to find and book drivers. Customers can describe a trip in Bangla, Banglish, or English, compare eligible drivers, and manage the booking in one place. Drivers manage their profiles and availability, while administrators review driver applications and oversee platform workflows.

## Features

- Multilingual trip requests in Bangla, Banglish, and English
- AI-assisted trip detail extraction, clarification, and driver recommendations
- Backend validation of booking details, driver eligibility, and availability
- Driver profiles, service areas, rates, and availability management
- Booking lifecycle and status updates
- Customer-driver booking chat and notifications
- Reviews, payment records, and commission tracking
- Role-based customer, driver, and administrator workflows
- Optional map and place-search integration

## Booking Workflow

1. A customer describes a trip and confirms the interpreted details.
2. The backend validates the request and finds eligible, available drivers.
3. The customer reviews the options and sends a booking request.
4. The driver accepts or declines the request.
5. After acceptance, the customer and driver can coordinate through booking chat.

AI assists with interpreting trip requests and recommending drivers. Booking validation and eligibility checks are handled by the backend.

## User Roles

| Role | Main capabilities |
| --- | --- |
| Customer | Create trip requests, compare drivers, book a driver, chat, and view booking history |
| Driver | Manage profile, service areas, rates, and availability; respond to booking requests |
| Administrator | Review driver applications, manage driver records, and oversee platform workflows |

## Technology Stack

- **Frontend:** React, Vite, Tailwind CSS
- **Backend:** Python, Django, Django REST Framework
- **Database:** SQLite by default; MySQL and PostgreSQL are configurable
- **Integrations:** Configurable AI providers and optional Google Maps services

## Repository Structure

```text
.
├── backend/
│   ├── accounts/       # Authentication, user roles, and account APIs
│   ├── ai_assistant/   # AI trip interpretation and recommendations
│   ├── bookings/       # Booking, payment, review, chat, and notification workflows
│   ├── drivers/        # Driver profiles, availability, and driver APIs
│   ├── config/         # Django settings and root URL configuration
│   ├── manage.py
│   └── requirements.txt
├── frontend/
│   ├── src/            # React application
│   ├── .env.example
│   └── package.json
└── docs/database/      # Database documentation and diagrams
```

## Getting Started

### Prerequisites

- Python and pip
- Node.js and npm

### 1. Run the backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

On Windows PowerShell, activate the virtual environment with:

```powershell
.venv\Scripts\Activate.ps1
```

The backend runs at `http://127.0.0.1:8000/`. SQLite is used by default, so no separate database server is needed for a basic local setup.

### 2. Run the frontend

Open a second terminal from the repository root:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Vite prints the frontend URL in the terminal. The example environment file sets the backend API URL to `http://127.0.0.1:8000/api`.

## Environment Configuration

Django reads optional settings from `backend/.env`. Configure only the services you use. For example:

```dotenv
DJANGO_SECRET_KEY=replace-with-a-local-secret
DJANGO_DEBUG=True
DB_ENGINE=sqlite
AI_PROVIDER=openrouter
OPENROUTER_API_KEY=your-provider-key
```

The backend supports provider settings for Gemini, Groq, OpenRouter, and xAI Grok. Set the matching API key for the provider you select. Keep all provider keys on the backend; never expose them through frontend variables or commit real secrets to GitHub.

The frontend `.env.example` contains:

- `VITE_API_BASE` — backend API base URL
- `VITE_GOOGLE_MAPS_API_KEY` — optional key for map and place-search features

Map search and exact map features require a properly restricted Google Maps API key. Core text-based booking requests can be used without it.

## API Overview

The Django API is served under `/api/` and includes routes for:

- Authentication and account management: `/api/auth/`
- Drivers and availability: `/api/drivers/`
- Bookings and related workflows: `/api/bookings/`
- AI trip assistance: `/api/ai/`

The Django administration site is available at `/admin/`.

## Development Checks

Run backend tests from the `backend/` directory:

```bash
python manage.py test
```

Build the frontend from the `frontend/` directory:

```bash
npm run build
```

## MVP Scope

DriveMate focuses on trip requests, driver discovery, booking coordination, and role-based platform workflows. Continuous live GPS tracking, production payment gateway processing, and automated government licence verification are outside the current MVP scope.

## Contributors

- [Tanzim Hasan](https://github.com/tanzim934) — booking, API, and admin workflows
- [Israt1063](https://github.com/Israt1063) — accounts, AI assistant, and core driver backend
- [Sabreena1385](https://github.com/Sabreena1385) — frontend application and integration
