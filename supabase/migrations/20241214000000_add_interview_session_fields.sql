-- Migration: Add interview session fields for AI agent
-- Date: 2024-12-14
-- Description: Adds fields for interview configuration, agent metadata, and transcript storage

-- Add interview configuration fields
ALTER TABLE interview_sessions
ADD COLUMN IF NOT EXISTS interview_type TEXT DEFAULT 'mixed'
  CHECK (interview_type IN ('technical', 'behavioral', 'mixed')),
ADD COLUMN IF NOT EXISTS target_role TEXT,
ADD COLUMN IF NOT EXISTS target_company TEXT,
ADD COLUMN IF NOT EXISTS job_description TEXT,
ADD COLUMN IF NOT EXISTS interview_config JSONB DEFAULT '{}'::jsonb;

-- Add agent metadata for state persistence (reconnection support)
ALTER TABLE interview_sessions
ADD COLUMN IF NOT EXISTS agent_metadata JSONB DEFAULT '{}'::jsonb;

-- Add transcript storage (JSONB array)
ALTER TABLE interview_sessions
ADD COLUMN IF NOT EXISTS transcript JSONB DEFAULT '[]'::jsonb;

-- Add error message field for failed/abandoned sessions
ALTER TABLE interview_sessions
ADD COLUMN IF NOT EXISTS error_message TEXT;

-- Create GIN index for efficient JSONB queries on transcript
CREATE INDEX IF NOT EXISTS idx_interview_sessions_transcript 
  ON interview_sessions USING GIN (transcript);

-- Create GIN index for agent_metadata
CREATE INDEX IF NOT EXISTS idx_interview_sessions_agent_metadata 
  ON interview_sessions USING GIN (agent_metadata);

-- Create index on interview_type for filtering
CREATE INDEX IF NOT EXISTS idx_interview_sessions_interview_type 
  ON interview_sessions (interview_type);

-- Create index on target_role for analytics
CREATE INDEX IF NOT EXISTS idx_interview_sessions_target_role 
  ON interview_sessions (target_role);

-- Update existing sessions to have default values
UPDATE interview_sessions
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
