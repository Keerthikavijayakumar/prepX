-- Migration: Add sections column to interview_sessions
-- Date: 2025-01-15
-- Description: Store interview plan sections (name, weight, question counts) as JSONB

-- ============================================================================
-- STEP 1: Add sections column
-- ============================================================================

ALTER TABLE public.interview_sessions
ADD COLUMN IF NOT EXISTS sections JSONB;

-- ============================================================================
-- STEP 2: Add comment
-- ============================================================================

COMMENT ON COLUMN public.interview_sessions.sections IS 'Interview sections with weights and question counts as JSON array: [{name, weight, min_questions, max_questions}]';

-- ============================================================================
-- STEP 3: Create index for sections queries (optional, for analytics)
-- ============================================================================

-- Index for querying sessions by section names (if needed for analytics)
CREATE INDEX IF NOT EXISTS idx_sessions_sections ON interview_sessions USING GIN (sections);
