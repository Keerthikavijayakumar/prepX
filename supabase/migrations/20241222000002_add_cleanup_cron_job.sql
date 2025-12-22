-- Migration: Add cleanup cron job for stale interview sessions
-- Date: 2024-12-22
-- Description: Creates a function to cleanup stale sessions and schedules it to run every 10 minutes

-- ============================================================================
-- STEP 1: Enable pg_cron extension
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ============================================================================
-- STEP 2: Create the Cleanup Function
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cleanup_stale_sessions()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Mark sessions as 'timeout' if they are active for > 60 mins
  -- (Assuming max interview duration is 30 mins, 60 mins is a safe buffer)
  UPDATE interview_sessions
  SET 
    status = 'timeout',
    ended_at = NOW(),
    feedback_summary = 'Session timed out due to inactivity or system error.'
  WHERE 
    status = 'active' 
    AND started_at < NOW() - INTERVAL '60 minutes';
    
  -- Log the cleanup action
  RAISE NOTICE 'Cleanup completed. Stale sessions marked as timeout.';
END;
$$;

-- ============================================================================
-- STEP 3: Schedule the Cron Job
-- ============================================================================

-- Remove existing job if it exists (check first to avoid errors)
DO $$
DECLARE
  job_exists boolean;
BEGIN
  -- Check if job exists first
  SELECT EXISTS (
    SELECT 1 FROM cron.job WHERE jobname = 'cleanup-zombie-sessions'
  ) INTO job_exists;
  
  -- Only try to unschedule if it exists
  IF job_exists THEN
    PERFORM cron.unschedule('cleanup-zombie-sessions');
  END IF;
END $$;

-- Schedule it to run every 10 minutes
SELECT cron.schedule(
  'cleanup-zombie-sessions',  -- Job Name
  '*/10 * * * *',              -- Cron Expression (Every 10 mins)
  'SELECT public.cleanup_stale_sessions()'
);

-- ============================================================================
-- STEP 4: Add Comments
-- ============================================================================

COMMENT ON FUNCTION public.cleanup_stale_sessions() IS 
  'Automatically marks stale interview sessions (active > 60 mins) as timeout. Runs every 10 minutes via pg_cron.';