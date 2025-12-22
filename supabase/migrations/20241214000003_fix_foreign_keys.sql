-- Migration: Fix Foreign Key References
-- Date: 2024-12-14
-- Description: Update foreign keys to point to public.users instead of auth.users

-- ============================================================================
-- DROP EXISTING FOREIGN KEY CONSTRAINTS
-- ============================================================================

-- Drop foreign key on resumes table
ALTER TABLE public.resumes
DROP CONSTRAINT IF EXISTS resumes_user_id_fkey;

-- Drop foreign key on interview_sessions table
ALTER TABLE public.interview_sessions
DROP CONSTRAINT IF EXISTS interview_sessions_user_id_fkey;

-- ============================================================================
-- ADD NEW FOREIGN KEY CONSTRAINTS
-- ============================================================================

-- Add foreign key on resumes pointing to public.users
ALTER TABLE public.resumes
ADD CONSTRAINT resumes_user_id_fkey 
  FOREIGN KEY (user_id) 
  REFERENCES public.users(id) 
  ON DELETE CASCADE;

-- Add foreign key on interview_sessions pointing to public.users
ALTER TABLE public.interview_sessions
ADD CONSTRAINT interview_sessions_user_id_fkey 
  FOREIGN KEY (user_id) 
  REFERENCES public.users(id) 
  ON DELETE CASCADE;

-- ============================================================================
-- VERIFICATION
-- ============================================================================

-- Verify foreign keys are correctly set
DO $$
DECLARE
  resumes_fk_exists BOOLEAN;
  sessions_fk_exists BOOLEAN;
  resumes_fk_correct BOOLEAN;
  sessions_fk_correct BOOLEAN;
BEGIN
  -- Check if foreign keys exist
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'resumes_user_id_fkey'
      AND table_name = 'resumes'
      AND constraint_type = 'FOREIGN KEY'
  ) INTO resumes_fk_exists;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'interview_sessions_user_id_fkey'
      AND table_name = 'interview_sessions'
      AND constraint_type = 'FOREIGN KEY'
  ) INTO sessions_fk_exists;

  -- Check if foreign keys point to correct table
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.constraint_column_usage
    WHERE constraint_name = 'resumes_user_id_fkey'
      AND table_name = 'users'
      AND table_schema = 'public'
  ) INTO resumes_fk_correct;

  SELECT EXISTS (
    SELECT 1
    FROM information_schema.constraint_column_usage
    WHERE constraint_name = 'interview_sessions_user_id_fkey'
      AND table_name = 'users'
      AND table_schema = 'public'
  ) INTO sessions_fk_correct;

  -- Raise notices
  IF resumes_fk_exists AND resumes_fk_correct THEN
    RAISE NOTICE '✅ resumes.user_id → public.users.id (correct)';
  ELSE
    RAISE EXCEPTION '❌ resumes foreign key not correctly set';
  END IF;

  IF sessions_fk_exists AND sessions_fk_correct THEN
    RAISE NOTICE '✅ interview_sessions.user_id → public.users.id (correct)';
  ELSE
    RAISE EXCEPTION '❌ interview_sessions foreign key not correctly set';
  END IF;

  RAISE NOTICE '✅ Migration completed successfully. All foreign keys now point to public.users';
END;
$$;

-- ============================================================================
-- COMMENTS
-- ============================================================================

COMMENT ON CONSTRAINT resumes_user_id_fkey ON public.resumes 
  IS 'Foreign key to public.users (not auth.users)';

COMMENT ON CONSTRAINT interview_sessions_user_id_fkey ON public.interview_sessions 
  IS 'Foreign key to public.users (not auth.users)';
