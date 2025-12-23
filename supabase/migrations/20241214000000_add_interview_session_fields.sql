-- Migration: Add interview session fields for AI agent
-- Date: 2024-12-14
-- Description: Adds fields for interview configuration, agent metadata, and transcript storage

-- Ensure interview_sessions table exists before altering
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

-- Add interview configuration fields
ALTER TABLE public.interview_sessions
ADD COLUMN IF NOT EXISTS interview_type TEXT DEFAULT 'mixed'
  CHECK (interview_type IN ('technical', 'behavioral', 'mixed')),
ADD COLUMN IF NOT EXISTS target_role TEXT,
ADD COLUMN IF NOT EXISTS target_company TEXT,
ADD COLUMN IF NOT EXISTS job_description TEXT,
ADD COLUMN IF NOT EXISTS interview_config JSONB DEFAULT '{}'::jsonb;

-- Add agent metadata for state persistence (reconnection support)
ALTER TABLE public.interview_sessions
ADD COLUMN IF NOT EXISTS agent_metadata JSONB DEFAULT '{}'::jsonb;

-- Add transcript storage (JSONB array)
ALTER TABLE public.interview_sessions
ADD COLUMN IF NOT EXISTS transcript JSONB DEFAULT '[]'::jsonb;

-- Add error message field for failed/abandoned sessions
ALTER TABLE public.interview_sessions
ADD COLUMN IF NOT EXISTS error_message TEXT;

-- Create GIN index for efficient JSONB queries on transcript
CREATE INDEX IF NOT EXISTS idx_interview_sessions_transcript 
  ON public.interview_sessions USING GIN (transcript);

-- Create GIN index for agent_metadata
CREATE INDEX IF NOT EXISTS idx_interview_sessions_agent_metadata 
  ON public.interview_sessions USING GIN (agent_metadata);

-- Create index on interview_type for filtering
CREATE INDEX IF NOT EXISTS idx_interview_sessions_interview_type 
  ON public.interview_sessions (interview_type);

-- Create index on target_role for analytics
CREATE INDEX IF NOT EXISTS idx_interview_sessions_target_role 
  ON public.interview_sessions (target_role);

-- Update existing sessions to have default values
UPDATE public.interview_sessions
SET 
  interview_type = 'mixed',
  interview_config = '{}'::jsonb,
  agent_metadata = '{}'::jsonb,
  transcript = '[]'::jsonb
WHERE interview_type IS NULL;

-- Add comment to table
COMMENT ON COLUMN interview_sessions.interview_type IS 'Type of interview: technical, behavioral, or mixed';
COMMENT ON COLUMN interview_sessions.target_role IS 'Target role for the interview (e.g., Software Engineer)';
COMMENT ON COLUMN interview_sessions.target_company IS 'Target company (optional)';
COMMENT ON COLUMN interview_sessions.job_description IS 'Job description for tailored questions (optional)';
COMMENT ON COLUMN interview_sessions.interview_config IS 'Additional interview configuration as JSON';
COMMENT ON COLUMN interview_sessions.agent_metadata IS 'Agent state for reconnection support (topics_covered, questions_asked, etc.)';
COMMENT ON COLUMN interview_sessions.transcript IS 'Full conversation transcript as JSONB array';
COMMENT ON COLUMN interview_sessions.error_message IS 'Error message if session failed or was abandoned';
