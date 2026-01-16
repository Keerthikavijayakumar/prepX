-- Migration: Remove unused database functions
-- These functions are no longer needed as stats are now calculated in the backend TypeScript code

-- Drop the functions that were replaced by TypeScript logic
DROP FUNCTION IF EXISTS get_user_stats(uuid);
DROP FUNCTION IF EXISTS update_user_stats_after_interview(uuid, numeric, integer, jsonb);
DROP FUNCTION IF EXISTS award_achievement(uuid, text);

-- Note: Tables (user_stats, daily_activity, achievements, user_achievements) are kept
-- as they are still used for data storage. Only the functions are removed.
