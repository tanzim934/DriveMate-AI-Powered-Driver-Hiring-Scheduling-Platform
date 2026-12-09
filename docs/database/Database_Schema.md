# DriveMate Database Schema

This document describes the exact relational database schema implemented by the DriveMate Django backend (`Django >=5.2,<5.3`, supporting PostgreSQL via `psycopg[binary]`, MySQL/MariaDB via `PyMySQL`, and SQLite for local development).

---

## 1. Table Inventory

The DriveMate database contains **23 tables** in total:
- **13 application domain tables** defined across `accounts`, `drivers`, `bookings`, and `ai_assistant`.
- **10 Django & DRF framework / M2M join tables** created by `django.contrib.auth`, `django.contrib.admin`, `django.contrib.contenttypes`, `django.contrib.sessions`, `django.db.migrations`, and `rest_framework.authtoken`.

### Application Domain Tables (13)

| # | Table Name | Django App | Model Class | Purpose |
|---|---|---|---|---|
| 1 | `accounts_user` | `accounts` | `User` | Custom user account (`AbstractUser`) with `role`, `phone`, and `profile_image` |
| 2 | `accounts_customerprofile` | `accounts` | `CustomerProfile` | Customer-specific profile (`1:1` with `accounts_user`) |
| 3 | `drivers_driverprofile` | `drivers` | `DriverProfile` | Driver profile, rates, verification status, media, and optimistic lock version |
| 4 | `drivers_drivervehicle` | `drivers` | `DriverVehicle` | Vehicle categories supported by a driver |
| 5 | `drivers_driverservicearea` | `drivers` | `DriverServiceArea` | Geographic service areas covered by a driver |
| 6 | `drivers_availabilityslot` | `drivers` | `AvailabilitySlot` | Date/time availability or unavailability windows for a driver |
| 7 | `bookings_booking` | `bookings` | `Booking` | Trip bookings with route, coordinates, schedule, fare, and status |
| 8 | `bookings_review` | `bookings` | `Review` | Customer rating (`1–5`) and comment for a completed booking |
| 9 | `bookings_payment` | `bookings` | `Payment` | Payment amount, method, and settlement status for a booking |
| 10 | `bookings_auditevent` | `bookings` | `AuditEvent` | Immutable audit log of booking, driver approval, and payment events |
| 11 | `bookings_bookingmessage` | `bookings` | `BookingMessage` | In-booking chat messages between customer and driver |
| 12 | `bookings_usernotification` | `bookings` | `UserNotification` | User notifications linked optionally to a booking |
| 13 | `ai_assistant_airequestlog` | `ai_assistant` | `AIRequestLog` | Request/response telemetry for AI booking interpretation calls |

### Framework & Auth Join Tables (10)

| # | Table Name | Source App | Purpose |
|---|---|---|---|
| 14 | `accounts_user_groups` | `accounts` (`AbstractUser`) | M2M join table (`accounts_user` ↔ `auth_group`) |
| 15 | `accounts_user_user_permissions` | `accounts` (`AbstractUser`) | M2M join table (`accounts_user` ↔ `auth_permission`) |
| 16 | `auth_group` | `django.contrib.auth` | Role/permission groups |
| 17 | `auth_group_permissions` | `django.contrib.auth` | M2M join table (`auth_group` ↔ `auth_permission`) |
| 18 | `auth_permission` | `django.contrib.auth` | Model permissions |
| 19 | `authtoken_token` | `rest_framework.authtoken` | DRF API auth tokens (`1:1` FK to `accounts_user`) |
| 20 | `django_admin_log` | `django.contrib.admin` | Django admin action log (`FK` to `accounts_user`, `django_content_type`) |
| 21 | `django_content_type` | `django.contrib.contenttypes` | Registered model content types |
| 22 | `django_migrations` | Django core | Applied migration history |
| 23 | `django_session` | `django.contrib.sessions` | Session storage |

---

## 2. Detailed Table Definitions

### 2.1 `accounts_user` (`accounts.User`)
Inherits `django.contrib.auth.models.AbstractUser`.

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` / `integer` | NO | `PRIMARY KEY` (auto-increment) |
| `password` | `CharField(128)` | `varchar(128)` | NO | Hashed password |
| `last_login` | `DateTimeField` | `timestamp with time zone` / `datetime` | YES | `NULL` |
| `is_superuser` | `BooleanField` | `boolean` / `bool` | NO | `False` |
| `username` | `CharField(150)` | `varchar(150)` | NO | `UNIQUE` |
| `first_name` | `CharField(150)` | `varchar(150)` | NO | `""` (`blank=True`) |
| `last_name` | `CharField(150)` | `varchar(150)` | NO | `""` (`blank=True`) |
| `email` | `EmailField(254)` | `varchar(254)` | NO | `""` (`blank=True`) |
| `is_staff` | `BooleanField` | `boolean` / `bool` | NO | `False` |
| `is_active` | `BooleanField` | `boolean` / `bool` | NO | `True` |
| `date_joined` | `DateTimeField` | `timestamp with time zone` / `datetime` | NO | `timezone.now` |
| `role` | `CharField(10)` | `varchar(10)` | NO | `'customer'` (`customer`, `driver`, `admin`) |
| `phone` | `CharField(20)` | `varchar(20)` | NO | `""` (`blank=True`) |
| `profile_image` | `ImageField(100)` | `varchar(100)` | YES | `NULL` (`upload_to="profile_images/"`) |

---

### 2.2 `accounts_customerprofile` (`accounts.CustomerProfile`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `user_id` | `OneToOneField` | `bigint` | NO | `UNIQUE`, `FK → accounts_user(id) ON DELETE CASCADE` |
| `default_pickup_area` | `CharField(100)` | `varchar(100)` | NO | `""` (`blank=True`) |
| `created_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now_add=True` |

---

### 2.3 `drivers_driverprofile` (`drivers.DriverProfile`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `user_id` | `OneToOneField` | `bigint` | NO | `UNIQUE`, `FK → accounts_user(id) ON DELETE CASCADE` |
| `license_number` | `CharField(50)` | `varchar(50)` | NO | `""` (`blank=True`) |
| `experience_years` | `PositiveSmallIntegerField` | `smallint` (CHECK `>= 0`) | NO | `0` |
| `rating` | `DecimalField(3, 2)` | `numeric(3, 2)` | NO | `0` |
| `rating_count` | `PositiveIntegerField` | `integer` (CHECK `>= 0`) | NO | `0` |
| `hourly_rate` | `PositiveIntegerField` | `integer` (CHECK `>= 0`) | NO | `300` |
| `one_way_rate` | `PositiveIntegerField` | `integer` (CHECK `>= 0`) | NO | `800` |
| `round_trip_rate` | `PositiveIntegerField` | `integer` (CHECK `>= 0`) | NO | `1400` |
| `status` | `CharField(10)` | `varchar(10)` | NO | `'pending'` (`pending`, `approved`, `rejected`), **indexed** |
| `photo` | `ImageField(100)` | `varchar(100)` | YES | `NULL` (`upload_to="driver_photos/"`) |
| `license_document` | `FileField(100)` | `varchar(100)` | YES | `NULL` (`PrivateFileSystemStorage`, `upload_to="license_documents/"`) |
| `booking_lock_version` | `PositiveBigIntegerField` | `bigint` (CHECK `>= 0`) | NO | `0` (`editable=False`) |
| `created_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now_add=True` |

**Indexes:**
- `drivers_driverprofile_status_f45e82bc` on `(status)`
- Auto unique index on `(user_id)`

---

### 2.4 `drivers_drivervehicle` (`drivers.DriverVehicle`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `driver_id` | `ForeignKey` | `bigint` | NO | `FK → drivers_driverprofile(id) ON DELETE CASCADE` |
| `category` | `CharField(10)` | `varchar(10)` | NO | Choices: `sedan`, `suv`, `microbus`, `pickup` |

**Constraints & Indexes:**
- `UNIQUE CONSTRAINT uniq_driver_vehicle` on `(driver_id, category)`
- `drivers_drivervehicle_driver_id_4f8f7718` on `(driver_id)`

---

### 2.5 `drivers_driverservicearea` (`drivers.DriverServiceArea`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `driver_id` | `ForeignKey` | `bigint` | NO | `FK → drivers_driverprofile(id) ON DELETE CASCADE` |
| `name` | `CharField(60)` | `varchar(60)` | NO | Service area name |

**Constraints & Indexes:**
- `UNIQUE CONSTRAINT uniq_driver_area` on `(driver_id, name)`
- `drivers_driverservicearea_driver_id_049fdc8b` on `(driver_id)`

---

### 2.6 `drivers_availabilityslot` (`drivers.AvailabilitySlot`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `driver_id` | `ForeignKey` | `bigint` | NO | `FK → drivers_driverprofile(id) ON DELETE CASCADE` |
| `date` | `DateField` | `date` | NO | **Indexed** |
| `start_time` | `TimeField` | `time` | NO | Slot start time |
| `end_time` | `TimeField` | `time` | NO | Slot end time |
| `is_available` | `BooleanField` | `boolean` | NO | `True` |

**Constraints & Indexes:**
- `CHECK CONSTRAINT slot_start_before_end`: `start_time < end_time`
- `drivers_availabilityslot_date_c9de75f5` on `(date)`
- `drivers_availabilityslot_driver_id_88fd821c` on `(driver_id)`
- `drivers_ava_driver__585f1a_idx` on `(driver_id, date)`

---

### 2.7 `bookings_booking` (`bookings.Booking`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `customer_id` | `ForeignKey` | `bigint` | NO | `FK → accounts_user(id) ON DELETE PROTECT` |
| `driver_id` | `ForeignKey` | `bigint` | NO | `FK → drivers_driverprofile(id) ON DELETE PROTECT` |
| `service_type` | `CharField(12)` | `varchar(12)` | NO | Choices: `hourly`, `one_way`, `round_trip` |
| `vehicle_category` | `CharField(10)` | `varchar(10)` | NO | Choices: `sedan`, `suv`, `microbus`, `pickup` |
| `pickup_location` | `CharField(255)` | `varchar(255)` | NO | Required |
| `destination` | `CharField(255)` | `varchar(255)` | NO | `""` (`blank=True`) |
| `pickup_lat` | `FloatField` | `double precision` / `real` | YES | `NULL` |
| `pickup_lng` | `FloatField` | `double precision` / `real` | YES | `NULL` |
| `destination_lat` | `FloatField` | `double precision` / `real` | YES | `NULL` |
| `destination_lng` | `FloatField` | `double precision` / `real` | YES | `NULL` |
| `date` | `DateField` | `date` | NO | Trip date |
| `start_time` | `TimeField` | `time` | NO | Start time |
| `end_time` | `TimeField` | `time` | NO | End time |
| `return_time` | `TimeField` | `time` | YES | `NULL` (used for `round_trip`) |
| `total_fare` | `PositiveIntegerField` | `integer` (CHECK `>= 0`) | NO | Server-calculated fare in BDT |
| `fare_breakdown` | `JSONField` | `jsonb` / `text` (`JSON_VALID`) | NO | `[]` (`default=list`) |
| `status` | `CharField(10)` | `varchar(10)` | NO | `'requested'` (`requested`, `accepted`, `rejected`, `cancelled`, `completed`), **indexed** |
| `created_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now_add=True` |
| `updated_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now=True` |

**Indexes & Ordering:**
- Default ordering: `["-created_at", "-id"]`
- `bookings_booking_status_380c5cb8` on `(status)`
- `bookings_booking_customer_id_6b4bdaa9` on `(customer_id)`
- `bookings_booking_driver_id_9201e376` on `(driver_id)`
- `bookings_bo_driver__2397da_idx` on `(driver_id, date, status)`

---

### 2.8 `bookings_review` (`bookings.Review`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `booking_id` | `OneToOneField` | `bigint` | NO | `UNIQUE`, `FK → bookings_booking(id) ON DELETE CASCADE` |
| `customer_id` | `ForeignKey` | `bigint` | NO | `FK → accounts_user(id) ON DELETE CASCADE` |
| `driver_id` | `ForeignKey` | `bigint` | NO | `FK → drivers_driverprofile(id) ON DELETE CASCADE` |
| `rating` | `PositiveSmallIntegerField` | `smallint` (CHECK `>= 0`) | NO | Django validators: `1 <= rating <= 5` |
| `comment` | `CharField(500)` | `varchar(500)` | NO | `""` (`blank=True`) |
| `created_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now_add=True` |

**Indexes:**
- Auto unique index on `(booking_id)`
- `bookings_review_customer_id_12892fb6` on `(customer_id)`
- `bookings_review_driver_id_613638d7` on `(driver_id)`

---

### 2.9 `bookings_payment` (`bookings.Payment`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `booking_id` | `OneToOneField` | `bigint` | NO | `UNIQUE`, `FK → bookings_booking(id) ON DELETE CASCADE` |
| `amount` | `PositiveIntegerField` | `integer` (CHECK `>= 0`) | NO | Fare amount |
| `method` | `CharField(10)` | `varchar(10)` | NO | `'cash'` (`cash`, `pay_later`, `bkash`, `nagad`, `card`) |
| `status` | `CharField(10)` | `varchar(10)` | NO | `'pending'` (`pending`, `paid`) |
| `paid_at` | `DateTimeField` | `timestamp with time zone` | YES | `NULL` |
| `created_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now_add=True` |

---

### 2.10 `bookings_auditevent` (`bookings.AuditEvent`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `actor_id` | `ForeignKey` | `bigint` | YES | `NULL`, `FK → accounts_user(id) ON DELETE SET NULL` |
| `booking_id` | `ForeignKey` | `bigint` | YES | `NULL`, `FK → bookings_booking(id) ON DELETE SET NULL` |
| `driver_id` | `ForeignKey` | `bigint` | YES | `NULL`, `FK → drivers_driverprofile(id) ON DELETE SET NULL` |
| `action` | `CharField(40)` | `varchar(40)` | NO | Event action identifier |
| `from_status` | `CharField(20)` | `varchar(20)` | NO | `""` (`blank=True`) |
| `to_status` | `CharField(20)` | `varchar(20)` | NO | `""` (`blank=True`) |
| `details` | `JSONField` | `jsonb` / `text` (`JSON_VALID`) | NO | `{}` (`default=dict`) |
| `created_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now_add=True` |

**Indexes & Ordering:**
- Default ordering: `["-created_at", "-id"]`
- `bookings_auditevent_actor_id_f994fc21` on `(actor_id)`
- `bookings_auditevent_booking_id_f81cfd87` on `(booking_id)`
- `bookings_auditevent_driver_id_c517439d` on `(driver_id)`

---

### 2.11 `bookings_bookingmessage` (`bookings.BookingMessage`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `booking_id` | `ForeignKey` | `bigint` | NO | `FK → bookings_booking(id) ON DELETE CASCADE` |
| `sender_id` | `ForeignKey` | `bigint` | NO | `FK → accounts_user(id) ON DELETE CASCADE` |
| `body` | `CharField(1000)` | `varchar(1000)` | NO | Message text |
| `created_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now_add=True` |

**Indexes & Ordering:**
- Default ordering: `["created_at", "id"]`
- `bookings_bookingmessage_booking_id_2e015474` on `(booking_id)`
- `bookings_bookingmessage_sender_id_e24b1a97` on `(sender_id)`
- `bookings_bo_booking_72041d_idx` on `(booking_id, id)`

---

### 2.12 `bookings_usernotification` (`bookings.UserNotification`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `recipient_id` | `ForeignKey` | `bigint` | NO | `FK → accounts_user(id) ON DELETE CASCADE` |
| `booking_id` | `ForeignKey` | `bigint` | YES | `NULL`, `FK → bookings_booking(id) ON DELETE CASCADE` |
| `kind` | `CharField(32)` | `varchar(32)` | NO | Notification type key |
| `title` | `CharField(120)` | `varchar(120)` | NO | Short title |
| `body` | `CharField(280)` | `varchar(280)` | NO | Notification message |
| `created_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now_add=True` |
| `read_at` | `DateTimeField` | `timestamp with time zone` | YES | `NULL` |

**Indexes & Ordering:**
- Default ordering: `["-created_at", "-id"]`
- `bookings_usernotification_booking_id_01b919ef` on `(booking_id)`
- `bookings_usernotification_recipient_id_eb0f38bd` on `(recipient_id)`
- `bookings_us_recipie_4c6e3a_idx` on `(recipient_id, read_at, created_at)`

---

### 2.13 `ai_assistant_airequestlog` (`ai_assistant.AIRequestLog`)

| Column | Django Type | PostgreSQL / SQL Type | Nullable | Default / Constraint |
|---|---|---|---|---|
| `id` | `BigAutoField` | `bigint` | NO | `PRIMARY KEY` |
| `user_id` | `ForeignKey` | `bigint` | YES | `NULL`, `FK → accounts_user(id) ON DELETE SET NULL` |
| `input_text` | `TextField` | `text` | NO | Raw user booking prompt |
| `output_json` | `JSONField` | `jsonb` / `text` (`JSON_VALID`) | NO | `{}` (`default=dict`) |
| `source` | `CharField(10)` | `varchar(10)` | NO | Provider/parser label (`gemini`, `fallback`, etc.) |
| `error_message` | `CharField(300)` | `varchar(300)` | NO | `""` (`blank=True`) |
| `latency_ms` | `PositiveIntegerField` | `integer` (CHECK `>= 0`) | NO | `0` |
| `created_at` | `DateTimeField` | `timestamp with time zone` | NO | `auto_now_add=True` |

**Indexes & Ordering:**
- Default ordering: `["-created_at"]`
- `ai_assistant_airequestlog_user_id_15fca93b` on `(user_id)`

---

## 3. Relationship Matrix

| Parent Table | Child Table | Cardinality | FK Column | `ON DELETE` |
|---|---|---|---|---|
| `accounts_user` | `accounts_customerprofile` | `1 : 0..1` | `user_id` (UK) | `CASCADE` |
| `accounts_user` | `drivers_driverprofile` | `1 : 0..1` | `user_id` (UK) | `CASCADE` |
| `accounts_user` | `bookings_booking` | `1 : N` | `customer_id` | `PROTECT` |
| `accounts_user` | `bookings_review` | `1 : N` | `customer_id` | `CASCADE` |
| `accounts_user` | `bookings_auditevent` | `0..1 : N` | `actor_id` (NULL) | `SET NULL` |
| `accounts_user` | `bookings_bookingmessage` | `1 : N` | `sender_id` | `CASCADE` |
| `accounts_user` | `bookings_usernotification` | `1 : N` | `recipient_id` | `CASCADE` |
| `accounts_user` | `ai_assistant_airequestlog` | `0..1 : N` | `user_id` (NULL) | `SET NULL` |
| `accounts_user` | `authtoken_token` | `1 : 0..1` | `user_id` (UK) | `CASCADE` |
| `drivers_driverprofile` | `drivers_drivervehicle` | `1 : N` | `driver_id` | `CASCADE` |
| `drivers_driverprofile` | `drivers_driverservicearea` | `1 : N` | `driver_id` | `CASCADE` |
| `drivers_driverprofile` | `drivers_availabilityslot` | `1 : N` | `driver_id` | `CASCADE` |
| `drivers_driverprofile` | `bookings_booking` | `1 : N` | `driver_id` | `PROTECT` |
| `drivers_driverprofile` | `bookings_review` | `1 : N` | `driver_id` | `CASCADE` |
| `drivers_driverprofile` | `bookings_auditevent` | `0..1 : N` | `driver_id` (NULL) | `SET NULL` |
| `bookings_booking` | `bookings_review` | `1 : 0..1` | `booking_id` (UK) | `CASCADE` |
| `bookings_booking` | `bookings_payment` | `1 : 0..1` | `booking_id` (UK) | `CASCADE` |
| `bookings_booking` | `bookings_auditevent` | `0..1 : N` | `booking_id` (NULL) | `SET NULL` |
| `bookings_booking` | `bookings_bookingmessage` | `1 : N` | `booking_id` | `CASCADE` |
| `bookings_booking` | `bookings_usernotification` | `0..1 : N` | `booking_id` (NULL) | `CASCADE` |
