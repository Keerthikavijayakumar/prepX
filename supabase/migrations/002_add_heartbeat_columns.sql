-- Add heartbeat tracking columns to interview_sessions table
-- These columns enable stale session detection and real-time progress tracking

ALTER TABLE interview_sessions
  ADD COLUMN IF NOT EXISTS last_heartbeat TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS elapsed_time INTEGER,
  ADD COLUMN IF NOT EXISTS current_section VARCHAR(255),
  ADD COLUMN IF NOT EXISTS questions_asked INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS agent_status VARCHAR(50) DEFAULT 'in_progress',
  ADD COLUMN IF NOT EXISTS disconnection_reason VARCHAR(100);

-- Add index for stale session detection (query sessions with old heartbeats)
CREATE INDEX IF NOT EXISTS idx_interview_sessions_heartbeat 
  ON interview_sessions(last_heartbeat, status);

-- Add comment for documentation
COMMENT ON COLUMN interview_sessions.last_heartbeat IS 'Last heartbeat timestamp from agent (sent every 30s)';
COMMENT ON COLUMN interview_sessions.elapsed_time IS 'Elapsed time in seconds from agent';
COMMENT ON COLUMN interview_sessions.current_section IS 'Current section name being interviewed';
COMMENT ON COLUMN interview_sessions.questions_asked IS 'Total questions asked so far';
COMMENT ON COLUMN interview_sessions.agent_status IS 'Agent status: in_progress, completed, crashed';
COMMENT ON COLUMN interview_sessions.disconnection_reason IS 'Reason for disconnection: ROOM_DELETED, CLIENT_INITIATED, TIMEOUT, etc.';
