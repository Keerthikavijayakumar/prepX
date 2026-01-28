-- Migration: Add actual_duration_seconds to interview_sessions
-- Date: 2025-01-16
-- Description: Store the actual time spent in interview (calculated from ended_at - started_at)

ALTER TABLE public.interview_sessions
ADD COLUMN IF NOT EXISTS actual_duration_seconds INTEGER;

COMMENT ON COLUMN public.interview_sessions.actual_duration_seconds IS 'Actual time spent in interview in seconds (ended_at - started_at)';
