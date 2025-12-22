-- Migration: Initial Database Schema
-- Date: 2024-12-14
-- Description: Complete baseline schema for TalentFlow application

-- ============================================================================
-- TABLES
-- ============================================================================

-- Users table (extends auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  resume_id UUID,
  completed_interviews_count INTEGER DEFAULT 0,
  CONSTRAINT users_pkey PRIMARY KEY (id),
  CONSTRAINT users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT users_resume_id_fkey FOREIGN KEY (resume_id) REFERENCES public.resumes(id) ON DELETE SET NULL
);

-- Resumes table
CREATE TABLE IF NOT EXISTS public.resumes (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  storage_url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  file_type TEXT NOT NULL,
  parsed_data JSONB,
  parsing_status TEXT NOT NULL DEFAULT 'pending'::text 
    CHECK (parsing_status = ANY (ARRAY['pending'::text, 'processing'::text, 'completed'::text, 'failed'::text])),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT resumes_pkey PRIMARY KEY (id),
  CONSTRAINT resumes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Interview sessions table
CREATE TABLE IF NOT EXISTS public.interview_sessions (
  id TEXT NOT NULL,
  user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'::text 
    CHECK (status = ANY (ARRAY['active'::text, 'completed'::text, 'ended_early'::text, 'timeout'::text])),
  start_time TIMESTAMPTZ NOT NULL DEFAULT now(),
  server_end_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ,
  end_reason TEXT 
    CHECK (end_reason = ANY (ARRAY['natural'::text, 'user_ended'::text, 'timeout'::text, 'error'::text])),
  livekit_room_name TEXT NOT NULL UNIQUE,
  score_overall NUMERIC,
  summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT interview_sessions_pkey PRIMARY KEY (id),
  CONSTRAINT interview_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- API rate limits table
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  endpoint VARCHAR NOT NULL,
  request_count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT api_rate_limits_pkey PRIMARY KEY (id),
  CONSTRAINT api_rate_limits_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE,
  CONSTRAINT api_rate_limits_user_id_endpoint_window_start_key UNIQUE (user_id, endpoint, window_start)
);

-- Active interviews capacity tracking (view or table)
CREATE TABLE IF NOT EXISTS public.active_interviews_capacity (
  id UUID NOT NULL DEFAULT gen_random_uuid(),
  timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  active_count INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT active_interviews_capacity_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- INDEXES
-- ============================================================================

-- Users indexes
CREATE INDEX IF NOT EXISTS idx_users_resume_id ON public.users(resume_id);

-- Resumes indexes
CREATE INDEX IF NOT EXISTS idx_resumes_user_id ON public.resumes(user_id);

-- Interview sessions indexes
CREATE INDEX IF NOT EXISTS idx_interview_sessions_user ON public.interview_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_interview_sessions_status ON public.interview_sessions(status);
CREATE INDEX IF NOT EXISTS idx_interview_sessions_active ON public.interview_sessions(status, server_end_time);
CREATE INDEX IF NOT EXISTS idx_sessions_user_status ON public.interview_sessions(user_id, status);
CREATE INDEX IF NOT EXISTS idx_sessions_active_capacity ON public.interview_sessions(status, server_end_time);
CREATE INDEX IF NOT EXISTS idx_sessions_timeout_enforcement ON public.interview_sessions(status, server_end_time);
CREATE INDEX IF NOT EXISTS idx_unique_active_session_per_user ON public.interview_sessions(user_id) 
  WHERE status = 'active';

-- API rate limits indexes
CREATE INDEX IF NOT EXISTS idx_rate_limits_lookup ON public.api_rate_limits(user_id, endpoint, window_start);

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

-- Function: Check API rate limit
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_user_id UUID,
  p_endpoint TEXT,
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_window_start TIMESTAMPTZ;
  v_current_count INTEGER;
BEGIN
  -- Calculate window start time
  v_window_start := date_trunc('minute', NOW()) -
    (EXTRACT(EPOCH FROM date_trunc('minute', NOW()))::INTEGER % p_window_seconds || ' seconds')::INTERVAL;

  -- Insert or update rate limit record
  INSERT INTO api_rate_limits (user_id, endpoint, window_start, request_count)
  VALUES (p_user_id, p_endpoint, v_window_start, 1)
  ON CONFLICT (user_id, endpoint, window_start)
  DO UPDATE SET request_count = api_rate_limits.request_count + 1
  RETURNING request_count INTO v_current_count;

  -- Return true if under limit
  RETURN v_current_count <= p_max_requests;
END;
$$;

-- Function: Clean up error sessions
CREATE OR REPLACE FUNCTION public.cleanup_error_sessions()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  -- Delete error sessions older than 1 hour
  DELETE FROM interview_sessions
  WHERE status = 'ended_early'
    AND end_reason = 'error'
    AND end_time < NOW() - INTERVAL '1 hour';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

-- Function: Increment completed interviews count
CREATE OR REPLACE FUNCTION public.increment_completed_interviews(user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE users
  SET completed_interviews_count = COALESCE(completed_interviews_count, 0) + 1
  WHERE id = user_id;
END;
$$;

-- Function: Update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Trigger: Auto-update updated_at on resumes
DROP TRIGGER IF EXISTS update_resumes_updated_at ON public.resumes;
CREATE TRIGGER update_resumes_updated_at
  BEFORE UPDATE ON public.resumes
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Trigger: Auto-update updated_at on interview_sessions
DROP TRIGGER IF EXISTS update_interview_sessions_updated_at ON public.interview_sessions;
CREATE TRIGGER update_interview_sessions_updated_at
  BEFORE UPDATE ON public.interview_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interview_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

-- Users policies
DROP POLICY IF EXISTS "Users can view own profile" ON public.users;
CREATE POLICY "Users can view own profile" ON public.users
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
CREATE POLICY "Users can update own profile" ON public.users
  FOR UPDATE USING (auth.uid() = id);

-- Resumes policies
DROP POLICY IF EXISTS "Users can view own resumes" ON public.resumes;
CREATE POLICY "Users can view own resumes" ON public.resumes
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own resumes" ON public.resumes;
CREATE POLICY "Users can insert own resumes" ON public.resumes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own resumes" ON public.resumes;
CREATE POLICY "Users can update own resumes" ON public.resumes
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own resumes" ON public.resumes;
CREATE POLICY "Users can delete own resumes" ON public.resumes
  FOR DELETE USING (auth.uid() = user_id);

-- Interview sessions policies
DROP POLICY IF EXISTS "Users can view own interview sessions" ON public.interview_sessions;
CREATE POLICY "Users can view own interview sessions" ON public.interview_sessions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own interview sessions" ON public.interview_sessions;
CREATE POLICY "Users can insert own interview sessions" ON public.interview_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own interview sessions" ON public.interview_sessions;
CREATE POLICY "Users can update own interview sessions" ON public.interview_sessions
  FOR UPDATE USING (auth.uid() = user_id);

-- API rate limits policies
DROP POLICY IF EXISTS "Users can view own rate limits" ON public.api_rate_limits;
CREATE POLICY "Users can view own rate limits" ON public.api_rate_limits
  FOR SELECT USING (auth.uid() = user_id);

-- ============================================================================
-- COMMENTS
-- ============================================================================

COMMENT ON TABLE public.users IS 'User profiles extending auth.users';
COMMENT ON TABLE public.resumes IS 'User uploaded resumes with parsed data';
COMMENT ON TABLE public.interview_sessions IS 'AI interview sessions with LiveKit integration';
COMMENT ON TABLE public.api_rate_limits IS 'API rate limiting tracking';

COMMENT ON COLUMN public.users.completed_interviews_count IS 'Total number of completed interviews';
COMMENT ON COLUMN public.resumes.parsed_data IS 'AI-parsed resume data (skills, experience, etc.)';
COMMENT ON COLUMN public.interview_sessions.server_end_time IS 'Server-authoritative end time for the interview';
COMMENT ON COLUMN public.interview_sessions.livekit_room_name IS 'LiveKit room identifier';
