# Database Schema & Migrations

**📌 This is the single source of truth for all database schemas, functions, indexes, and migrations.**

## Table of Contents

1. [Current Schema](#current-schema)
2. [Functions](#functions)
3. [Indexes](#indexes)
4. [Constraints](#constraints)
5. [Views](#views)
6. [Migrations](#migrations)
7. [Rollback Scripts](#rollback-scripts)

---

## Current Schema

### Table: `users`

```sql
CREATE TABLE public.users (
  id uuid NOT NULL,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  resume_id uuid,
  completed_interviews_count integer DEFAULT 0,
  CONSTRAINT users_pkey PRIMARY KEY (id),
  CONSTRAINT users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT users_resume_id_fkey FOREIGN KEY (resume_id) REFERENCES public.resumes(id) ON DELETE SET NULL
);
```

**Columns:**

- `id` - UUID, references auth.users(id)
- `name` - User's full name
- `email` - Unique email address
- `created_at` - Account creation timestamp
- `resume_id` - Reference to uploaded resume (nullable)
- `completed_interviews_count` - Counter for beta limit (default: 0)

---

### Table: `resumes`

```sql
CREATE TABLE public.resumes (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  storage_url text NOT NULL,
  file_name text NOT NULL,
  file_size integer NOT NULL,
  file_type text NOT NULL,
  parsed_data jsonb,
  parsing_status text NOT NULL DEFAULT 'pending'::text
    CHECK (parsing_status = ANY (ARRAY['pending'::text, 'processing'::text, 'completed'::text, 'failed'::text])),
  created_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at timestamp with time zone NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT resumes_pkey PRIMARY KEY (id),
  CONSTRAINT resumes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
```

**Columns:**

- `id` - UUID primary key
- `user_id` - Reference to auth.users
- `storage_url` - Supabase storage URL
- `file_name` - Original filename
- `file_size` - Size in bytes
- `file_type` - MIME type
- `parsed_data` - Extracted resume data (JSONB)
- `parsing_status` - Processing status (pending/processing/completed/failed)
- `created_at` - Upload timestamp
- `updated_at` - Last update timestamp

---

### Table: `interview_sessions`

```sql
CREATE TABLE public.interview_sessions (
  id text NOT NULL,
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active'::text
    CHECK (status = ANY (ARRAY['active'::text, 'completed'::text, 'ended_early'::text, 'timeout'::text])),
  start_time timestamp with time zone NOT NULL DEFAULT now(),
  server_end_time timestamp with time zone NOT NULL,
  end_time timestamp with time zone,
  end_reason text
    CHECK (end_reason = ANY (ARRAY['natural'::text, 'user_ended'::text, 'timeout'::text, 'error'::text])),
  livekit_room_name text NOT NULL UNIQUE,
  score_overall numeric,
  summary text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT interview_sessions_pkey PRIMARY KEY (id),
  CONSTRAINT interview_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
```

**Columns:**

- `id` - Session ID (format: ABC-123-XYZ)
- `user_id` - Reference to auth.users
- `status` - Session status (active/completed/ended_early/timeout)
- `start_time` - When session started
- `server_end_time` - When session should auto-timeout
- `end_time` - When session actually ended (nullable)
- `end_reason` - Why session ended (natural/user_ended/timeout/error)
- `livekit_room_name` - LiveKit room name (unique)
- `score_overall` - Interview score (nullable)
- `summary` - Interview summary (nullable)
- `created_at` - Record creation timestamp
- `updated_at` - Record update timestamp

---

### Table: `api_rate_limits`

```sql
CREATE TABLE public.api_rate_limits (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  endpoint character varying(100) NOT NULL,
  request_count integer NOT NULL DEFAULT 1,
  window_start timestamp with time zone NOT NULL DEFAULT now(),
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT api_rate_limits_pkey PRIMARY KEY (id),
  CONSTRAINT api_rate_limits_user_id_endpoint_window_start_key UNIQUE (user_id, endpoint, window_start),
  CONSTRAINT api_rate_limits_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
```

**Columns:**

- `id` - UUID primary key
- `user_id` - Reference to auth.users
- `endpoint` - API endpoint path
- `request_count` - Number of requests in current window
- `window_start` - Start of rate limit window
- `created_at` - Record creation timestamp

---

## Functions

### Function: `increment_completed_interviews`

**Purpose:** Atomically increment user's completed interview count

```sql
CREATE OR REPLACE FUNCTION increment_completed_interviews(user_id UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE users
  SET completed_interviews_count = COALESCE(completed_interviews_count, 0) + 1
  WHERE id = user_id;
END;
$$ LANGUAGE plpgsql;
```

**Usage:**

```sql
SELECT increment_completed_interviews('user-uuid');
```

---

### Function: `check_rate_limit`

**Purpose:** Check and increment rate limit for user/endpoint

```sql
CREATE OR REPLACE FUNCTION check_rate_limit(
  p_user_id UUID,
  p_endpoint VARCHAR(100),
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN AS $$
DECLARE
  v_window_start TIMESTAMPTZ;
  v_current_count INTEGER;
BEGIN
  -- Calculate window start (round down to window boundary)
  v_window_start := date_trunc('minute', NOW()) -
    (EXTRACT(EPOCH FROM date_trunc('minute', NOW()))::INTEGER % p_window_seconds || ' seconds')::INTERVAL;

  -- Try to insert or update
  INSERT INTO api_rate_limits (user_id, endpoint, window_start, request_count)
  VALUES (p_user_id, p_endpoint, v_window_start, 1)
  ON CONFLICT (user_id, endpoint, window_start)
  DO UPDATE SET request_count = api_rate_limits.request_count + 1
  RETURNING request_count INTO v_current_count;

  -- Return true if under limit
  RETURN v_current_count <= p_max_requests;
END;
$$ LANGUAGE plpgsql;
```

**Usage:**

```sql
-- Returns true if under limit, false if over limit
SELECT check_rate_limit('user-uuid', '/api/interviews/start', 3, 60);
```

---

### Function: `cleanup_failed_sessions`

**Purpose:** Delete old failed interview sessions

```sql
CREATE OR REPLACE FUNCTION cleanup_failed_sessions()
RETURNS INTEGER AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  -- Delete sessions that are ended_early with error reason and older than 1 hour
  DELETE FROM interview_sessions
  WHERE status = 'ended_early'
    AND end_reason = 'error'
    AND end_time < NOW() - INTERVAL '1 hour';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
```

**Usage:**

```sql
-- Returns number of deleted sessions
SELECT cleanup_failed_sessions();
```

---

### Function: `cleanup_old_rate_limits`

**Purpose:** Delete old rate limit records

```sql
CREATE OR REPLACE FUNCTION cleanup_old_rate_limits()
RETURNS INTEGER AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM api_rate_limits
  WHERE window_start < NOW() - INTERVAL '1 hour';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
```

**Usage:**

```sql
-- Returns number of deleted records
SELECT cleanup_old_rate_limits();
```

---

## Indexes

### On `interview_sessions`

```sql
-- Unique constraint: Only one active session per user
CREATE UNIQUE INDEX idx_unique_active_session_per_user
ON interview_sessions (user_id)
WHERE status = 'active';

-- Performance: Capacity check queries
CREATE INDEX idx_sessions_active_capacity
ON interview_sessions (status, server_end_time)
WHERE status = 'active';

-- Performance: Timeout enforcement queries
CREATE INDEX idx_sessions_timeout_enforcement
ON interview_sessions (status, server_end_time)
WHERE status = 'active';

-- Performance: User session lookups
CREATE INDEX idx_sessions_user_status
ON interview_sessions (user_id, status);
```

### On `api_rate_limits`

```sql
-- Performance: Rate limit lookups
CREATE INDEX idx_rate_limits_lookup
ON api_rate_limits (user_id, endpoint, window_start);
```

---

## Constraints

### Primary Keys

- `users.id` - UUID
- `resumes.id` - UUID
- `interview_sessions.id` - TEXT
- `api_rate_limits.id` - UUID

### Foreign Keys

- `users.id` → `auth.users.id` (CASCADE)
- `users.resume_id` → `resumes.id` (SET NULL)
- `resumes.user_id` → `auth.users.id` (CASCADE)
- `interview_sessions.user_id` → `auth.users.id` (CASCADE)
- `api_rate_limits.user_id` → `auth.users.id` (CASCADE)

### Unique Constraints

- `users.email` - Unique email addresses
- `interview_sessions.livekit_room_name` - Unique room names
- `api_rate_limits.(user_id, endpoint, window_start)` - Unique rate limit windows

### Check Constraints

- `interview_sessions.status` - Must be one of: active, completed, ended_early, timeout
- `interview_sessions.end_reason` - Must be one of: natural, user_ended, timeout, error
- `resumes.parsing_status` - Must be one of: pending, processing, completed, failed

---

## Views

### View: `active_interviews_capacity`

**Purpose:** Monitor current system capacity

```sql
CREATE OR REPLACE VIEW active_interviews_capacity AS
SELECT
  COUNT(*) as current_active,
  5 as max_capacity,  -- Update this to match INTERVIEW_CONFIG.MAX_CONCURRENT_INTERVIEWS
  5 - COUNT(*) as available_slots,
  CASE
    WHEN COUNT(*) >= 5 THEN 'FULL'
    WHEN COUNT(*) >= 4 THEN 'ALMOST_FULL'
    ELSE 'AVAILABLE'
  END as status
FROM interview_sessions
WHERE status = 'active'
  AND server_end_time > NOW();
```

**Usage:**

```sql
SELECT * FROM active_interviews_capacity;
-- Returns: current_active, max_capacity, available_slots, status
```

---

## Migrations

This document contains all database scripts needed for the interview system.

## Migration 1: Atomic Increment Function

**Purpose:** Fix race condition in `completed_interviews_count` increment

**Run this in Supabase SQL Editor:**

```sql
-- Create atomic increment function
CREATE OR REPLACE FUNCTION increment_completed_interviews(user_id UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE users
  SET completed_interviews_count = COALESCE(completed_interviews_count, 0) + 1
  WHERE id = user_id;
END;
$$ LANGUAGE plpgsql;
```

**Verification:**

```sql
-- Test the function
SELECT completed_interviews_count FROM users WHERE id = 'your-user-id';
SELECT increment_completed_interviews('your-user-id');
SELECT completed_interviews_count FROM users WHERE id = 'your-user-id';
-- Should increment by 1
```

---

## Migration 2: Unique Active Session Constraint

**Purpose:** Prevent multiple active sessions per user (race condition fix)

**Run this in Supabase SQL Editor:**

```sql
-- Create unique partial index for active sessions per user
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_session_per_user
ON interview_sessions (user_id)
WHERE status = 'active';
```

**Verification:**

```sql
-- This should work (first active session)
INSERT INTO interview_sessions (id, user_id, status, start_time, server_end_time, livekit_room_name)
VALUES ('TEST-001-AAA', 'your-user-id', 'active', NOW(), NOW() + INTERVAL '30 minutes', 'INTERVIEW-TEST-001-AAA');

-- This should FAIL with unique constraint violation (second active session)
INSERT INTO interview_sessions (id, user_id, status, start_time, server_end_time, livekit_room_name)
VALUES ('TEST-002-BBB', 'your-user-id', 'active', NOW(), NOW() + INTERVAL '30 minutes', 'INTERVIEW-TEST-002-BBB');

-- Clean up test data
DELETE FROM interview_sessions WHERE id IN ('TEST-001-AAA', 'TEST-002-BBB');
```

---

## Migration 3: Global Capacity Check Constraint

**Purpose:** Prevent exceeding max concurrent interviews (race condition fix)

**Note:** This is complex to implement at DB level. We'll use application-level advisory locks instead (see code implementation).

**Optional - Add monitoring view:**

```sql
-- Create view to monitor active interview capacity
CREATE OR REPLACE VIEW active_interviews_capacity AS
SELECT
  COUNT(*) as current_active,
  5 as max_capacity,  -- Update this to match INTERVIEW_CONFIG.MAX_CONCURRENT_INTERVIEWS
  5 - COUNT(*) as available_slots,
  CASE
    WHEN COUNT(*) >= 5 THEN 'FULL'
    WHEN COUNT(*) >= 4 THEN 'ALMOST_FULL'
    ELSE 'AVAILABLE'
  END as status
FROM interview_sessions
WHERE status = 'active'
  AND server_end_time > NOW();
```

**Verification:**

```sql
-- Check current capacity
SELECT * FROM active_interviews_capacity;
```

---

## Migration 4: Add Index for Performance

**Purpose:** Optimize capacity check and timeout queries

**Run this in Supabase SQL Editor:**

```sql
-- Index for capacity check query
CREATE INDEX IF NOT EXISTS idx_sessions_active_capacity
ON interview_sessions (status, server_end_time)
WHERE status = 'active';

-- Index for timeout enforcement query
CREATE INDEX IF NOT EXISTS idx_sessions_timeout_enforcement
ON interview_sessions (status, server_end_time)
WHERE status = 'active';

-- Index for user session lookup
CREATE INDEX IF NOT EXISTS idx_sessions_user_status
ON interview_sessions (user_id, status);
```

**Verification:**

```sql
-- Check indexes exist
SELECT
  schemaname,
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE tablename = 'interview_sessions'
ORDER BY indexname;
```

---

## Migration 5: Add Cleanup Policy for Failed Sessions

**Purpose:** Auto-cleanup sessions that failed during creation

**Run this in Supabase SQL Editor:**

```sql
-- Create function to cleanup old failed sessions
CREATE OR REPLACE FUNCTION cleanup_failed_sessions()
RETURNS INTEGER AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  -- Delete sessions that are ended_early with error reason and older than 1 hour
  DELETE FROM interview_sessions
  WHERE status = 'ended_early'
    AND end_reason = 'error'
    AND end_time < NOW() - INTERVAL '1 hour';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
```

**Verification:**

```sql
-- Test cleanup function
SELECT cleanup_failed_sessions();
```

**Optional - Schedule with pg_cron (if available):**

```sql
-- Run cleanup every hour
SELECT cron.schedule(
  'cleanup-failed-sessions',
  '0 * * * *',  -- Every hour
  $$SELECT cleanup_failed_sessions();$$
);
```

---

## Migration 6: Add Rate Limiting Table

**Purpose:** Track API rate limits per user

**Run this in Supabase SQL Editor:**

```sql
-- Create rate limiting table
CREATE TABLE IF NOT EXISTS api_rate_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint VARCHAR(100) NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, endpoint, window_start)
);

-- Index for rate limit lookups
CREATE INDEX IF NOT EXISTS idx_rate_limits_lookup
ON api_rate_limits (user_id, endpoint, window_start);

-- Function to check and increment rate limit
CREATE OR REPLACE FUNCTION check_rate_limit(
  p_user_id UUID,
  p_endpoint VARCHAR(100),
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN AS $$
DECLARE
  v_window_start TIMESTAMPTZ;
  v_current_count INTEGER;
BEGIN
  -- Calculate window start (round down to window boundary)
  v_window_start := date_trunc('minute', NOW()) -
    (EXTRACT(EPOCH FROM date_trunc('minute', NOW()))::INTEGER % p_window_seconds || ' seconds')::INTERVAL;

  -- Try to insert or update
  INSERT INTO api_rate_limits (user_id, endpoint, window_start, request_count)
  VALUES (p_user_id, p_endpoint, v_window_start, 1)
  ON CONFLICT (user_id, endpoint, window_start)
  DO UPDATE SET request_count = api_rate_limits.request_count + 1
  RETURNING request_count INTO v_current_count;

  -- Return true if under limit
  RETURN v_current_count <= p_max_requests;
END;
$$ LANGUAGE plpgsql;

-- Cleanup old rate limit records (optional, run periodically)
CREATE OR REPLACE FUNCTION cleanup_old_rate_limits()
RETURNS INTEGER AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM api_rate_limits
  WHERE window_start < NOW() - INTERVAL '1 hour';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
```

**Verification:**

```sql
-- Test rate limiting
SELECT check_rate_limit('your-user-id'::UUID, '/start', 3, 60);  -- Should return true
SELECT check_rate_limit('your-user-id'::UUID, '/start', 3, 60);  -- Should return true
SELECT check_rate_limit('your-user-id'::UUID, '/start', 3, 60);  -- Should return true
SELECT check_rate_limit('your-user-id'::UUID, '/start', 3, 60);  -- Should return false (over limit)

-- Check current limits
SELECT * FROM api_rate_limits WHERE user_id = 'your-user-id';

-- Cleanup test data
DELETE FROM api_rate_limits WHERE user_id = 'your-user-id';
```

---

## Migration Summary

Run migrations in this order:

1. ✅ **Migration 1** - Atomic increment function (REQUIRED)
2. ✅ **Migration 2** - Unique active session constraint (REQUIRED)
3. ✅ **Migration 3** - Monitoring view (OPTIONAL)
4. ✅ **Migration 4** - Performance indexes (RECOMMENDED)
5. ✅ **Migration 5** - Failed session cleanup (RECOMMENDED)
6. ✅ **Migration 6** - Rate limiting (RECOMMENDED)

## Rollback Scripts

If you need to rollback any migration:

```sql
-- Rollback Migration 1
DROP FUNCTION IF EXISTS increment_completed_interviews(UUID);

-- Rollback Migration 2
DROP INDEX IF EXISTS idx_unique_active_session_per_user;

-- Rollback Migration 3
DROP VIEW IF EXISTS active_interviews_capacity;

-- Rollback Migration 4
DROP INDEX IF EXISTS idx_sessions_active_capacity;
DROP INDEX IF EXISTS idx_sessions_timeout_enforcement;
DROP INDEX IF EXISTS idx_sessions_user_status;

-- Rollback Migration 5
DROP FUNCTION IF EXISTS cleanup_failed_sessions();

-- Rollback Migration 6
DROP FUNCTION IF EXISTS cleanup_old_rate_limits();
DROP FUNCTION IF EXISTS check_rate_limit(UUID, VARCHAR, INTEGER, INTEGER);
DROP TABLE IF EXISTS api_rate_limits;
```

---

## Post-Migration Verification

After running all migrations, verify:

```sql
-- Check all functions exist
SELECT routine_name, routine_type
FROM information_schema.routines
WHERE routine_schema = 'public'
  AND routine_name IN (
    'increment_completed_interviews',
    'cleanup_failed_sessions',
    'check_rate_limit',
    'cleanup_old_rate_limits'
  );

-- Check all indexes exist
SELECT indexname
FROM pg_indexes
WHERE tablename IN ('interview_sessions', 'api_rate_limits')
  AND schemaname = 'public';

-- Check constraint exists
SELECT conname, contype
FROM pg_constraint
WHERE conrelid = 'interview_sessions'::regclass;
```
