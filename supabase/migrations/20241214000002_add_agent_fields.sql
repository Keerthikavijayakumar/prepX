-- Migration: Add AI Agent Fields to Interview Sessions
-- Date: 2024-12-14
-- Description: Adds fields for interview configuration, agent metadata, and transcript storage

-- ============================================================================
-- ADD NEW COLUMNS
-- ============================================================================

-- Add interview configuration fields
ALTER TABLE public.interview_sessions
ADD COLUMN IF NOT EXISTS duration_minutes INTEGER DEFAULT 30 CHECK (duration_minutes IN (15, 30)),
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

-- Update status check constraint to include new statuses
ALTER TABLE public.interview_sessions
DROP CONSTRAINT IF EXISTS interview_sessions_status_check;

ALTER TABLE public.interview_sessions
ADD CONSTRAINT interview_sessions_status_check 
  CHECK (status = ANY (ARRAY['active'::text, 'completed'::text, 'ended_early'::text, 'timeout'::text, 'failed'::text, 'abandoned'::text]));

-- ============================================================================
-- CREATE INDEXES
-- ============================================================================

-- GIN index for efficient JSONB queries on transcript
CREATE INDEX IF NOT EXISTS idx_interview_sessions_transcript 
  ON public.interview_sessions USING GIN (transcript);

-- GIN index for agent_metadata
CREATE INDEX IF NOT EXISTS idx_interview_sessions_agent_metadata 
  ON public.interview_sessions USING GIN (agent_metadata);

-- Index on interview_type for filtering
CREATE INDEX IF NOT EXISTS idx_interview_sessions_interview_type 
  ON public.interview_sessions (interview_type);

-- Index on target_role for analytics
CREATE INDEX IF NOT EXISTS idx_interview_sessions_target_role 
  ON public.interview_sessions (target_role);

-- Index on duration_minutes for analytics
CREATE INDEX IF NOT EXISTS idx_interview_sessions_duration 
  ON public.interview_sessions (duration_minutes);

-- ============================================================================
-- UPDATE EXISTING DATA
-- ============================================================================

-- Update existing sessions to have default values
UPDATE public.interview_sessions
SET 
  duration_minutes = 30,
  interview_type = 'mixed',
  interview_config = '{}'::jsonb,
  agent_metadata = '{}'::jsonb,
  transcript = '[]'::jsonb
WHERE duration_minutes IS NULL;

-- ============================================================================
-- COMMENTS
-- ============================================================================

COMMENT ON COLUMN public.interview_sessions.duration_minutes IS 'Interview duration in minutes (15 or 30)';
COMMENT ON COLUMN public.interview_sessions.interview_type IS 'Type of interview: technical, behavioral, or mixed';
COMMENT ON COLUMN public.interview_sessions.target_role IS 'Target role for the interview (e.g., Software Engineer)';
COMMENT ON COLUMN public.interview_sessions.target_company IS 'Target company (optional)';
COMMENT ON COLUMN public.interview_sessions.job_description IS 'Job description for tailored questions (optional)';
COMMENT ON COLUMN public.interview_sessions.interview_config IS 'Additional interview configuration as JSON';
COMMENT ON COLUMN public.interview_sessions.agent_metadata IS 'Agent state for reconnection support (topics_covered, questions_asked, etc.)';
COMMENT ON COLUMN public.interview_sessions.transcript IS 'Full conversation transcript as JSONB array with timestamps';
COMMENT ON COLUMN public.interview_sessions.error_message IS 'Error message if session failed or was abandoned';

-- ============================================================================
-- FUNCTIONS FOR AGENT SUPPORT
-- ============================================================================

-- Function: Get active session count (for capacity management)
CREATE OR REPLACE FUNCTION public.get_active_sessions_count()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  active_count INTEGER;
BEGIN
  SELECT COUNT(*)
  INTO active_count
  FROM public.interview_sessions
  WHERE status = 'active'
    AND server_end_time > NOW();
  
  RETURN active_count;
END;
$$;

-- Function: Check if user has active session
CREATE OR REPLACE FUNCTION public.user_has_active_session(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  has_active BOOLEAN;
BEGIN
  SELECT EXISTS(
    SELECT 1
    FROM public.interview_sessions
    WHERE user_id = p_user_id
      AND status = 'active'
      AND server_end_time > NOW()
  ) INTO has_active;
  
  RETURN has_active;
END;
$$;

-- Function: Auto-complete expired sessions
CREATE OR REPLACE FUNCTION public.auto_complete_expired_sessions()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  updated_count INTEGER;
BEGIN
  UPDATE public.interview_sessions
  SET 
    status = 'timeout',
    end_time = NOW(),
    end_reason = 'timeout',
    updated_at = NOW()
  WHERE status = 'active'
    AND server_end_time <= NOW();
  
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  RETURN updated_count;
END;
$$;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Trigger: Auto-update server_end_time when duration changes
CREATE OR REPLACE FUNCTION public.update_server_end_time()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.duration_minutes IS NOT NULL AND NEW.start_time IS NOT NULL THEN
    NEW.server_end_time := NEW.start_time + (NEW.duration_minutes || ' minutes')::INTERVAL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_update_server_end_time ON public.interview_sessions;
CREATE TRIGGER trigger_update_server_end_time
  BEFORE INSERT OR UPDATE OF duration_minutes, start_time
  ON public.interview_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_server_end_time();

-- Trigger: Increment completed interviews on completion
CREATE OR REPLACE FUNCTION public.auto_increment_completed_interviews()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'completed' AND OLD.status != 'completed' THEN
    PERFORM public.increment_completed_interviews(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_increment_completed_interviews ON public.interview_sessions;
CREATE TRIGGER trigger_increment_completed_interviews
  AFTER UPDATE OF status
  ON public.interview_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_increment_completed_interviews();

-- ============================================================================
-- RLS POLICIES FOR AGENT ACCESS
-- ============================================================================

-- Service role can access all sessions (for agent)
DROP POLICY IF EXISTS "Service role can manage all sessions" ON public.interview_sessions;
CREATE POLICY "Service role can manage all sessions" ON public.interview_sessions
  FOR ALL
  USING (auth.jwt()->>'role' = 'service_role');

-- ============================================================================
-- GRANT PERMISSIONS
-- ============================================================================

-- Grant execute permissions on new functions
GRANT EXECUTE ON FUNCTION public.get_active_sessions_count() TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_active_session(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.auto_complete_expired_sessions() TO service_role;

-- ============================================================================
-- VALIDATION
-- ============================================================================

-- Verify all columns were added
DO $$
DECLARE
  missing_columns TEXT[];
BEGIN
  SELECT ARRAY_AGG(column_name)
  INTO missing_columns
  FROM (
    VALUES 
      ('duration_minutes'),
      ('interview_type'),
      ('target_role'),
      ('target_company'),
      ('job_description'),
      ('interview_config'),
      ('agent_metadata'),
      ('transcript'),
      ('error_message')
  ) AS required(column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'interview_sessions'
      AND column_name = required.column_name
  );
  
  IF array_length(missing_columns, 1) > 0 THEN
    RAISE EXCEPTION 'Migration incomplete. Missing columns: %', array_to_string(missing_columns, ', ');
  ELSE
    RAISE NOTICE 'Migration completed successfully. All columns added.';
  END IF;
END;
$$;
