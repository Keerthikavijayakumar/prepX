-- Migration: Recreate interview_sessions table for v3.0 architecture
-- Date: 2024-12-22
-- Description: Drop old interview_sessions table and create new one with complexity, transcript, and feedback fields

-- ============================================================================
-- STEP 1: Drop existing table and dependencies
-- ============================================================================

-- Drop existing indexes
DROP INDEX IF EXISTS public.idx_interview_sessions_user;
DROP INDEX IF EXISTS public.idx_interview_sessions_status;
DROP INDEX IF EXISTS public.idx_interview_sessions_active;
DROP INDEX IF EXISTS public.idx_sessions_user_status;
DROP INDEX IF EXISTS public.idx_sessions_active_capacity;
DROP INDEX IF EXISTS public.idx_sessions_timeout_enforcement;
DROP INDEX IF EXISTS public.idx_unique_active_session_per_user;

-- Drop existing table
DROP TABLE IF EXISTS public.interview_sessions CASCADE;

-- ============================================================================
-- STEP 2: Create Enums for strict typing
-- ============================================================================

-- Drop existing types if they exist
DROP TYPE IF EXISTS interview_complexity CASCADE;
DROP TYPE IF EXISTS interview_status CASCADE;

-- Create new types
CREATE TYPE interview_complexity AS ENUM ('beginner', 'intermediate', 'advanced');
CREATE TYPE interview_status AS ENUM ('active', 'completed', 'failed', 'timeout');

-- ============================================================================
-- STEP 3: Create new interview_sessions table
-- ============================================================================

CREATE TABLE public.interview_sessions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  
  -- Session State
  room_name text NOT NULL UNIQUE,
  status interview_status DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT now(),
  started_at TIMESTAMPTZ DEFAULT now(),
  ended_at TIMESTAMPTZ,
  
  -- User Configuration (Inputs)
  duration_minutes INTEGER CHECK (duration_minutes IN (15, 30)),
  complexity interview_complexity DEFAULT 'intermediate',
  target_role TEXT,
  target_company TEXT,
  job_description TEXT,

  -- Interview Outcomes (Outputs)
  score_overall NUMERIC(4,1),
  feedback_summary TEXT,
  feedback_details JSONB,
  transcript JSONB,
  
  -- Constraints
  CONSTRAINT interview_sessions_pkey PRIMARY KEY (id),
  CONSTRAINT interview_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- ============================================================================
-- STEP 4: Create Indexes
-- ============================================================================

-- Index for dashboard performance (user's interview history)
CREATE INDEX idx_sessions_user_date ON interview_sessions(user_id, started_at DESC);

-- Index for status queries
CREATE INDEX idx_sessions_status ON interview_sessions(status);

-- Unique constraint: Only one active session per user
CREATE UNIQUE INDEX idx_unique_active_session_per_user 
ON interview_sessions (user_id) 
WHERE status = 'active';

-- Index for cleanup queries (finding stale sessions)
CREATE INDEX idx_sessions_cleanup ON interview_sessions(status, started_at)
WHERE status = 'active';

-- ============================================================================
-- STEP 5: Enable Row Level Security
-- ============================================================================

ALTER TABLE public.interview_sessions ENABLE ROW LEVEL SECURITY;

-- Users can view their own interview sessions
DROP POLICY IF EXISTS "Users can view own interview sessions" ON public.interview_sessions;
CREATE POLICY "Users can view own interview sessions" ON public.interview_sessions
  FOR SELECT USING (auth.uid() = user_id);

-- Users can insert their own interview sessions
DROP POLICY IF EXISTS "Users can insert own interview sessions" ON public.interview_sessions;
CREATE POLICY "Users can insert own interview sessions" ON public.interview_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Users can update their own interview sessions
DROP POLICY IF EXISTS "Users can update own interview sessions" ON public.interview_sessions;
CREATE POLICY "Users can update own interview sessions" ON public.interview_sessions
  FOR UPDATE USING (auth.uid() = user_id);

-- ============================================================================
-- STEP 6: Add Comments
-- ============================================================================

COMMENT ON TABLE public.interview_sessions IS 'AI interview sessions with complexity levels, transcripts, and feedback';
COMMENT ON COLUMN public.interview_sessions.complexity IS 'Interview difficulty level: beginner (supportive), intermediate (standard), advanced (strict)';
COMMENT ON COLUMN public.interview_sessions.transcript IS 'Sanitized chat transcript as JSON array';
COMMENT ON COLUMN public.interview_sessions.feedback_details IS 'Structured feedback with strengths and weaknesses';
COMMENT ON COLUMN public.interview_sessions.job_description IS 'Optional job description for context (truncated to ~1500 chars in code)';
