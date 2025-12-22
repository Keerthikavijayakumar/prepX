# Supabase Cron Job Setup

## Overview

This document provides instructions for setting up the automated cleanup cron job in Supabase to handle stale interview sessions.

## What It Does

The cron job automatically marks interview sessions as "timeout" if they have been in "active" status for more than 60 minutes. This prevents "zombie sessions" that could block users from starting new interviews.

## Setup Instructions

### Step 1: Run Database Migrations

Run these migrations in order in your Supabase SQL Editor:

1. **Fix Rate Limit Function** (if not already done)

   ```bash
   # File: supabase/migrations/20241222000000_fix_rate_limit_function.sql
   ```

2. **Recreate Interview Sessions Table**

   ```bash
   # File: supabase/migrations/20241222000001_recreate_interview_sessions.sql
   ```

   ⚠️ **WARNING**: This will drop the existing `interview_sessions` table and all its data!

3. **Add Cleanup Cron Job**
   ```bash
   # File: supabase/migrations/20241222000002_add_cleanup_cron_job.sql
   ```

### Step 2: Verify Cron Job Installation

After running the migrations, verify the cron job is installed:

```sql
-- Check if pg_cron extension is enabled
SELECT * FROM pg_extension WHERE extname = 'pg_cron';

-- View scheduled cron jobs
SELECT * FROM cron.job WHERE jobname = 'cleanup-zombie-sessions';

-- Check the cleanup function exists
SELECT routine_name
FROM information_schema.routines
WHERE routine_name = 'cleanup_stale_sessions';
```

### Step 3: Test the Cleanup Function

You can manually test the cleanup function:

```sql
-- Run the cleanup function manually
SELECT public.cleanup_stale_sessions();

-- Check for any sessions that would be cleaned up
SELECT id, user_id, status, started_at,
       NOW() - started_at as age
FROM interview_sessions
WHERE status = 'active'
  AND started_at < NOW() - INTERVAL '60 minutes';
```

## Cron Schedule

The cron job runs every 10 minutes with the following schedule:

```
*/10 * * * *
```

This means:

- Runs at: 00, 10, 20, 30, 40, 50 minutes past every hour
- Frequency: 144 times per day
- Impact: Minimal (lightweight query)

## How It Works

1. **Trigger**: Cron job runs every 10 minutes
2. **Query**: Finds all sessions where:
   - `status = 'active'`
   - `started_at < NOW() - 60 minutes`
3. **Action**: Updates matching sessions:
   - Sets `status = 'timeout'`
   - Sets `ended_at = NOW()`
   - Sets `feedback_summary = 'Session timed out due to inactivity or system error.'`

## Monitoring

### Check Cron Job Logs

Supabase doesn't provide direct access to cron logs, but you can monitor the cleanup by:

```sql
-- Count timeout sessions created in the last hour
SELECT COUNT(*)
FROM interview_sessions
WHERE status = 'timeout'
  AND ended_at > NOW() - INTERVAL '1 hour';

-- View recent timeout sessions
SELECT id, user_id, started_at, ended_at, feedback_summary
FROM interview_sessions
WHERE status = 'timeout'
ORDER BY ended_at DESC
LIMIT 10;
```

### Check for Stale Sessions

```sql
-- Find any sessions that should have been cleaned up
SELECT id, user_id, status, started_at,
       NOW() - started_at as age
FROM interview_sessions
WHERE status = 'active'
  AND started_at < NOW() - INTERVAL '65 minutes';
```

## Troubleshooting

### Cron Job Not Running

If the cron job isn't running:

1. **Check if pg_cron is enabled:**

   ```sql
   SELECT * FROM pg_extension WHERE extname = 'pg_cron';
   ```

   If not found, run:

   ```sql
   CREATE EXTENSION IF NOT EXISTS pg_cron;
   ```

2. **Verify the job is scheduled:**

   ```sql
   SELECT * FROM cron.job WHERE jobname = 'cleanup-zombie-sessions';
   ```

3. **Manually reschedule if needed:**

   ```sql
   -- Remove existing job
   SELECT cron.unschedule('cleanup-zombie-sessions');

   -- Reschedule
   SELECT cron.schedule(
     'cleanup-zombie-sessions',
     '*/10 * * * *',
     'SELECT public.cleanup_stale_sessions()'
   );
   ```

### Function Not Found

If you get "function does not exist" error:

```sql
-- Recreate the function
CREATE OR REPLACE FUNCTION public.cleanup_stale_sessions()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE interview_sessions
  SET
    status = 'timeout',
    ended_at = NOW(),
    feedback_summary = 'Session timed out due to inactivity or system error.'
  WHERE
    status = 'active'
    AND started_at < NOW() - INTERVAL '60 minutes';

  RAISE NOTICE 'Cleanup completed. Stale sessions marked as timeout.';
END;
$$;
```

## Alternative: Node.js Cron (If pg_cron Unavailable)

If your Supabase plan doesn't support pg_cron, you can use a Node.js cron job instead:

1. Install the package:

   ```bash
   npm install node-cron
   ```

2. Create `src/cron/cleanup.ts`:

   ```typescript
   import cron from "node-cron";
   import { supabase } from "../config/supabase";

   export const startCleanupJob = () => {
     cron.schedule("*/10 * * * *", async () => {
       console.log("[Cron] Running zombie session cleanup...");

       const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

       const { error, count } = await supabase
         .from("interview_sessions")
         .update({
           status: "timeout",
           ended_at: new Date().toISOString(),
           feedback_summary: "System: Auto-closed due to inactivity.",
         })
         .eq("status", "active")
         .lt("started_at", oneHourAgo);

       if (error) console.error("[Cron] Cleanup failed:", error);
       else console.log(`[Cron] Cleaned up ${count || 0} stale sessions.`);
     });
   };
   ```

3. Initialize in `src/index.ts`:

   ```typescript
   import { startCleanupJob } from "./cron/cleanup";

   // After app initialization
   startCleanupJob();
   ```

## Environment Variables

Ensure these are set in your `.env` file:

```env
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
AGENT_SECRET_KEY=your_agent_secret_key
```

## Security Notes

- The cleanup function uses `SECURITY DEFINER` to run with elevated privileges
- Only the cron job and authorized backend services can execute it
- The function only updates sessions, never deletes them (for audit trail)

## Next Steps

After setting up the cron job:

1. ✅ Verify migrations ran successfully
2. ✅ Check cron job is scheduled
3. ✅ Test the cleanup function manually
4. ✅ Monitor for the first few runs
5. ✅ Update backend code to use new schema
6. ✅ Update agent code to use new `/agent/feedback` endpoint
