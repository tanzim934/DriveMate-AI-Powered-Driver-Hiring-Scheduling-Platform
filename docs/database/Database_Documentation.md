# DriveMate Database Documentation

## 1. Database Overview

DriveMate uses a relational schema managed by the **Django ORM** and **Django Migrations**. It powers user accounts and role-based access (`customer`, `driver`, `admin`), driver onboarding and verification, vehicle and service-area matching, conflict-free time-slot scheduling, fare calculation, in-booking chat, notifications, reviews, payments, audit logging, and AI request telemetry.

- **ER Diagram:** See [ER_Diagram.png](./ER_Diagram.png) and editable source [ER_Diagram.mmd](./ER_Diagram.mmd).
- **Schema Specification:** See [Database_Schema.md](./Database_Schema.md).
- **Sample Seed Data:** See [Sample_Data_Guide.md](./Sample_Data_Guide.md).

---

## 2. Database Technology

- **ORM & Migration Framework:** Django `>=5.2,<5.3` (`django.db.models` & `django.db.migrations`)
- **Primary Target / Production Engine:** **PostgreSQL** (`psycopg[binary]>=3.2`, selected via `DB_ENGINE=postgres`)
- **Supported Alternative Engines** (configured in `backend/config/settings.py`):
  - **SQLite** (default when `DB_ENGINE` is unset or `sqlite`, stored locally at `backend/db.sqlite3`)
  - **MySQL / MariaDB** (`PyMySQL>=1.1`, selected via `DB_ENGINE=mysql`, `utf8mb4` charset)
- **Timezone Configuration:** `TIME_ZONE = "Asia/Dhaka"`, `USE_TZ = True`
- **Authentication:** Custom `AUTH_USER_MODEL = "accounts.User"` paired with `rest_framework.authtoken` (`authtoken_token` table).

---

## 3. Application Modules, Tables & Field Descriptions

### 3.1 `accounts` App

#### `accounts_user` (`User`)
Extends `AbstractUser` with platform role and contact attributes.
- `id`: Auto-incrementing `BigAutoField` primary key.
- `username`, `password`, `email`, `first_name`, `last_name`, `is_active`, `is_staff`, `is_superuser`, `last_login`, `date_joined`: Standard Django authentication fields. Note that `User.save()` forces `role = "admin"` whenever `is_superuser=True`.
- `role`: Role enum (`customer`, `driver`, `admin`; default `customer`).
- `phone`: Optional phone number (`varchar(20)`).
- `profile_image`: Optional public image path under `MEDIA_ROOT/profile_images/`.

#### `accounts_customerprofile` (`CustomerProfile`)
- `id`: Primary key.
- `user_id`: `OneToOneField` to `accounts_user` (`CASCADE`). Automatically created by `post_save` signal (`accounts/signals.py`) when a `User` has `role="customer"`.
- `default_pickup_area`: Optional preferred pickup area (`varchar(100)`).
- `created_at`: Creation timestamp.

---

### 3.2 `drivers` App

#### `drivers_driverprofile` (`DriverProfile`)
- `id`: Primary key.
- `user_id`: `OneToOneField` to `accounts_user` (`CASCADE`). Automatically created by `post_save` signal when `role="driver"`, which also notifies active `admin` users via `UserNotification`.
- `license_number`: Driver's license identifier (`varchar(50)`).
- `experience_years`: Non-negative small integer (`default=0`).
- `rating`: `DECIMAL(3, 2)` aggregated average rating (`default=0`), updated automatically when a `Review` is submitted.
- `rating_count`: Count of submitted reviews (`default=0`).
- `hourly_rate`, `one_way_rate`, `round_trip_rate`: Authoritative driver rates in BDT (`default=300`, `800`, `1400`). Fare calculations are always performed server-side.
- `status`: Verification workflow state (`pending`, `approved`, `rejected`; `default=pending`; indexed).
- `photo`: Optional public driver photo (`MEDIA_ROOT/driver_photos/`).
- `license_document`: Optional private license document stored via `PrivateFileSystemStorage` outside `MEDIA_ROOT` (`backend/private_media/license_documents/`) and served only through authenticated endpoints.
- `booking_lock_version`: Non-editable `PositiveBigIntegerField` incremented inside `@transaction.atomic` before `select_for_update()` to serialize concurrent booking creations/state transitions even on SQLite.
- `created_at`: Creation timestamp.

#### `drivers_drivervehicle` (`DriverVehicle`)
- `driver_id`: `ForeignKey` to `drivers_driverprofile` (`CASCADE`).
- `category`: Vehicle category (`sedan`, `suv`, `microbus`, `pickup`).
- Unique constraint `uniq_driver_vehicle` prevents duplicate vehicle categories per driver.

#### `drivers_driverservicearea` (`DriverServiceArea`)
- `driver_id`: `ForeignKey` to `drivers_driverprofile` (`CASCADE`).
- `name`: Area name (`varchar(60)`).
- Unique constraint `uniq_driver_area` prevents duplicate area entries per driver.

#### `drivers_availabilityslot` (`AvailabilitySlot`)
- `driver_id`: `ForeignKey` to `drivers_driverprofile` (`CASCADE`).
- `date`: Indexed `DateField`.
- `start_time`, `end_time`: Time window bounds enforced by `CHECK (start_time < end_time)` (`slot_start_before_end`).
- `is_available`: Boolean flag (`True` = available slot, `False` = blocked/unavailable window). If a driver has no rows for a given date, the matching engine treats the driver as available by default unless conflicting bookings exist.

---

### 3.3 `bookings` App

#### `bookings_booking` (`Booking`)
- `customer_id`: `ForeignKey` to `accounts_user` (`ON DELETE PROTECT` — users with bookings cannot be deleted silently).
- `driver_id`: `ForeignKey` to `drivers_driverprofile` (`ON DELETE PROTECT`).
- `service_type`: `hourly`, `one_way`, or `round_trip`.
- `vehicle_category`: `sedan`, `suv`, `microbus`, or `pickup`.
- `pickup_location`, `destination`: Address strings (`varchar(255)`).
- `pickup_lat`, `pickup_lng`, `destination_lat`, `destination_lng`: Optional `FloatField` coordinates from place selection / geocoding.
- `date`, `start_time`, `end_time`, `return_time`: Trip schedule; `return_time` is optional and used by `round_trip` bookings.
- `total_fare`: Authoritative server-calculated fare (`PositiveIntegerField`).
- `fare_breakdown`: `JSONField` list storing itemized fare lines.
- `status`: Lifecycle state (`requested`, `accepted`, `rejected`, `cancelled`, `completed`; `default=requested`; indexed).
- `created_at`, `updated_at`: Timestamps.
- Composite index `bookings_bo_driver__2397da_idx` on `(driver_id, date, status)` accelerates conflict checks.

#### `bookings_review` (`Review`)
- `booking_id`: `OneToOneField` to `bookings_booking` (`CASCADE`) — enforces at most one review per booking.
- `customer_id`: `ForeignKey` to `accounts_user` (`CASCADE`).
- `driver_id`: `ForeignKey` to `drivers_driverprofile` (`CASCADE`).
- `rating`: Integer validated between `1` and `5`.
- `comment`: Optional feedback (`varchar(500)`).

#### `bookings_payment` (`Payment`)
- `booking_id`: `OneToOneField` to `bookings_booking` (`CASCADE`).
- `amount`: Payment amount (`PositiveIntegerField`).
- `method`: `cash` (default), `pay_later`, `bkash`, `nagad`, `card`.
- `status`: `pending` (default) or `paid`.
- `paid_at`: Nullable payment completion timestamp.

#### `bookings_auditevent` (`AuditEvent`)
- `actor_id`, `booking_id`, `driver_id`: Nullable `ForeignKey` references with `ON DELETE SET NULL` so audit history survives entity deletion.
- `action`: Event name (`booking_created`, `booking_accept`, `payment_updated`, etc.).
- `from_status`, `to_status`: Status transition snapshot.
- `details`: `JSONField` metadata dictionary.
- `created_at`: Timestamp.

#### `bookings_bookingmessage` (`BookingMessage`)
- `booking_id`: `ForeignKey` to `bookings_booking` (`CASCADE`).
- `sender_id`: `ForeignKey` to `accounts_user` (`CASCADE`).
- `body`: Chat message content (`varchar(1000)`).
- Composite index `bookings_bo_booking_72041d_idx` on `(booking_id, id)` supports incremental polling (`after_id`).

#### `bookings_usernotification` (`UserNotification`)
- `recipient_id`: `ForeignKey` to `accounts_user` (`CASCADE`).
- `booking_id`: Nullable `ForeignKey` to `bookings_booking` (`CASCADE`).
- `kind`, `title`, `body`: Notification classification and content.
- `read_at`: Nullable timestamp (`NULL` indicates unread).
- Composite index `bookings_us_recipie_4c6e3a_idx` on `(recipient_id, read_at, created_at)` speeds up unread badge queries.

---

### 3.4 `ai_assistant` App

#### `ai_assistant_airequestlog` (`AIRequestLog`)
- `user_id`: Nullable `ForeignKey` to `accounts_user` (`SET NULL`).
- `input_text`: Raw multilingual user prompt (Bangla, Banglish, or English).
- `output_json`: Structured parser output JSON (`JSONField`).
- `source`: Parser engine used (e.g., `gemini`, `fallback`).
- `error_message`: Error details if provider failed (`varchar(300)`).
- `latency_ms`: Request latency in milliseconds.
- `created_at`: Timestamp.

---

## 4. Key Constraints & Integrity Rules

1. **Booking Conflict & Concurrency Control:**
   - `create_booking` and `_apply_action_locked` (`bookings/services.py`) run inside `@transaction.atomic`.
   - `DriverProfile.booking_lock_version` is atomically incremented, followed by `select_for_update()` on `DriverProfile` and `Booking`, preventing double-booking race conditions.
2. **Referential Protection:**
   - `Booking.customer` and `Booking.driver` use `ON DELETE PROTECT` to preserve transactional booking history.
   - `AuditEvent` and `AIRequestLog` use `ON DELETE SET NULL` to keep historical logs intact.
3. **Uniqueness & Domain Constraints:**
   - `accounts_user.username` is globally `UNIQUE`.
   - `CustomerProfile.user`, `DriverProfile.user`, `Review.booking`, and `Payment.booking` are `OneToOneField` (`UNIQUE`).
   - `DriverVehicle` enforces `UNIQUE (driver_id, category)`.
   - `DriverServiceArea` enforces `UNIQUE (driver_id, name)`.
   - `AvailabilitySlot` enforces `CHECK (start_time < end_time)`.
   - `Review.rating` enforces `1 <= rating <= 5` via Django validators.

---

## 5. Migration History

All 12 application migration files are preserved inside `backend/<app>/migrations/`:

| App | Migrations |
|---|---|
| `accounts` | `0001_initial`, `0002_user_profile_image` |
| `drivers` | `0001_initial`, `0002_driverprofile_photo`, `0003_driverprofile_license_document`, `0004_driverprofile_booking_lock_version` |
| `bookings` | `0001_initial`, `0002_alter_payment_method_auditevent`, `0003_alter_booking_destination_and_more`, `0004_bookingmessage`, `0005_booking_destination_lat_booking_destination_lng_and_more` |
| `ai_assistant` | `0001_initial` |

---

## 6. Database Setup Instructions (PostgreSQL & Local Development)

### Step 1: Create PostgreSQL Database (PostgreSQL Mode)

```sql
CREATE DATABASE drivemate;
CREATE USER drivemate_user WITH PASSWORD 'change-me-strong-password';
ALTER ROLE drivemate_user SET client_encoding TO 'utf8';
ALTER ROLE drivemate_user SET default_transaction_isolation TO 'read committed';
ALTER ROLE drivemate_user SET timezone TO 'Asia/Dhaka';
GRANT ALL PRIVILEGES ON DATABASE drivemate TO drivemate_user;
```

### Step 2: Configure Environment Variables (`.env`)

Create `backend/.env` from `backend/.env.example` (never commit `.env` to Git). To use PostgreSQL, set:

```env
DJANGO_SECRET_KEY=change-me-to-a-long-random-string
DJANGO_DEBUG=True
DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1

DB_ENGINE=postgres
DB_NAME=drivemate
DB_USER=drivemate_user
DB_PASSWORD=change-me-strong-password
DB_HOST=127.0.0.1
DB_PORT=5432
```

For local SQLite development without PostgreSQL, set `DB_ENGINE=sqlite` (Django stores the file at `backend/db.sqlite3`).

### Step 3: Install Backend Dependencies & Run Migrations

```bash
cd backend
python -m venv venv
# Linux/macOS: source venv/bin/activate
# Windows PowerShell: .\venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate
```

> **Note:** Running `manage.py migrate` requires the full Django `backend/` project codebase (not only the `migrations/` folders), because `drivers/migrations/0003_driverprofile_license_document.py` imports `drivers.storage.PrivateFileSystemStorage`.
