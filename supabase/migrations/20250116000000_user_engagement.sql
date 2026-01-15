-- Migration: User Engagement Features
-- Date: 2025-01-16
-- Description: Add tables for stats tracking, achievements, and daily activity

-- ============================================================================
-- USER STATS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  
  -- Core stats
  total_interviews INTEGER NOT NULL DEFAULT 0,
  total_practice_time_seconds INTEGER NOT NULL DEFAULT 0,
  avg_score NUMERIC(4,2) DEFAULT NULL,
  best_score NUMERIC(4,2) DEFAULT NULL,
  worst_score NUMERIC(4,2) DEFAULT NULL,
  
  -- Streak tracking
  current_streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  last_practice_date DATE DEFAULT NULL,
  
  -- Skill breakdown (aggregated from interviews)
  skill_scores JSONB DEFAULT '{}',
  
  -- Score tracking for trends
  recent_scores NUMERIC(4,2)[] DEFAULT '{}',
  score_improvement NUMERIC(4,2) DEFAULT 0,
  
  -- Timestamps
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- DAILY ACTIVITY TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.daily_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  activity_date DATE NOT NULL,
  interviews_completed INTEGER NOT NULL DEFAULT 0,
  total_time_seconds INTEGER NOT NULL DEFAULT 0,
  avg_score_today NUMERIC(4,2) DEFAULT NULL,
  best_score_today NUMERIC(4,2) DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  CONSTRAINT daily_activity_user_date_unique UNIQUE(user_id, activity_date)
);

-- ============================================================================
-- ACHIEVEMENTS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  icon VARCHAR(50) NOT NULL,
  category VARCHAR(50) NOT NULL CHECK (category IN ('milestone', 'streak', 'performance', 'improvement', 'special')),
  points INTEGER NOT NULL DEFAULT 0,
  requirement_type VARCHAR(50) NOT NULL,
  requirement_value INTEGER NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- USER ACHIEVEMENTS TABLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  achievement_id UUID NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notified BOOLEAN NOT NULL DEFAULT FALSE,
  
  CONSTRAINT user_achievements_unique UNIQUE(user_id, achievement_id)
);

-- ============================================================================
-- INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_user_stats_user_id ON public.user_stats(user_id);
CREATE INDEX IF NOT EXISTS idx_user_stats_streak ON public.user_stats(current_streak DESC);
CREATE INDEX IF NOT EXISTS idx_daily_activity_user_date ON public.daily_activity(user_id, activity_date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_activity_date ON public.daily_activity(activity_date DESC);
CREATE INDEX IF NOT EXISTS idx_user_achievements_user ON public.user_achievements(user_id);
CREATE INDEX IF NOT EXISTS idx_user_achievements_earned ON public.user_achievements(user_id, earned_at DESC);
CREATE INDEX IF NOT EXISTS idx_achievements_category ON public.achievements(category, sort_order);
CREATE INDEX IF NOT EXISTS idx_achievements_active ON public.achievements(is_active) WHERE is_active = TRUE;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

-- Auto-update updated_at on user_stats
DROP TRIGGER IF EXISTS update_user_stats_updated_at ON public.user_stats;
CREATE TRIGGER update_user_stats_updated_at
  BEFORE UPDATE ON public.user_stats
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Auto-update updated_at on daily_activity
DROP TRIGGER IF EXISTS update_daily_activity_updated_at ON public.daily_activity;
CREATE TRIGGER update_daily_activity_updated_at
  BEFORE UPDATE ON public.daily_activity
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

-- Function: Update user stats after interview completion
CREATE OR REPLACE FUNCTION public.update_user_stats_after_interview(
  p_user_id UUID,
  p_score NUMERIC,
  p_duration_seconds INTEGER,
  p_skill_scores JSONB DEFAULT '{}'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_today DATE := CURRENT_DATE;
  v_yesterday DATE := CURRENT_DATE - INTERVAL '1 day';
  v_current_streak INTEGER;
  v_last_practice DATE;
  v_new_avg NUMERIC;
  v_scores NUMERIC[];
BEGIN
  -- Upsert user_stats
  INSERT INTO public.user_stats (user_id, total_interviews, total_practice_time_seconds, avg_score, best_score, worst_score, current_streak, last_practice_date, skill_scores)
  VALUES (p_user_id, 1, p_duration_seconds, p_score, p_score, p_score, 1, v_today, p_skill_scores)
  ON CONFLICT (user_id) DO UPDATE SET
    total_interviews = user_stats.total_interviews + 1,
    total_practice_time_seconds = user_stats.total_practice_time_seconds + p_duration_seconds,
    avg_score = ROUND((COALESCE(user_stats.avg_score, 0) * user_stats.total_interviews + p_score) / (user_stats.total_interviews + 1), 2),
    best_score = GREATEST(COALESCE(user_stats.best_score, 0), p_score),
    worst_score = CASE 
      WHEN user_stats.worst_score IS NULL THEN p_score
      ELSE LEAST(user_stats.worst_score, p_score)
    END,
    recent_scores = CASE
      WHEN array_length(user_stats.recent_scores, 1) >= 10 THEN
        array_append(user_stats.recent_scores[2:10], p_score)
      ELSE
        array_append(COALESCE(user_stats.recent_scores, '{}'), p_score)
    END,
    skill_scores = CASE
      WHEN p_skill_scores != '{}' THEN
        jsonb_build_object(
          'communication', ROUND((COALESCE((user_stats.skill_scores->>'communication')::NUMERIC, 0) * user_stats.total_interviews + COALESCE((p_skill_scores->>'communication')::NUMERIC, 0)) / (user_stats.total_interviews + 1), 2),
          'technical', ROUND((COALESCE((user_stats.skill_scores->>'technical')::NUMERIC, 0) * user_stats.total_interviews + COALESCE((p_skill_scores->>'technical')::NUMERIC, 0)) / (user_stats.total_interviews + 1), 2),
          'problem_solving', ROUND((COALESCE((user_stats.skill_scores->>'problem_solving')::NUMERIC, 0) * user_stats.total_interviews + COALESCE((p_skill_scores->>'problem_solving')::NUMERIC, 0)) / (user_stats.total_interviews + 1), 2)
        )
      ELSE user_stats.skill_scores
    END,
    current_streak = CASE
      WHEN user_stats.last_practice_date = v_today THEN user_stats.current_streak
      WHEN user_stats.last_practice_date = v_yesterday THEN user_stats.current_streak + 1
      ELSE 1
    END,
    longest_streak = GREATEST(
      user_stats.longest_streak,
      CASE
        WHEN user_stats.last_practice_date = v_today THEN user_stats.current_streak
        WHEN user_stats.last_practice_date = v_yesterday THEN user_stats.current_streak + 1
        ELSE 1
      END
    ),
    last_practice_date = v_today,
    updated_at = NOW();

  -- Upsert daily_activity
  INSERT INTO public.daily_activity (user_id, activity_date, interviews_completed, total_time_seconds, avg_score_today, best_score_today)
  VALUES (p_user_id, v_today, 1, p_duration_seconds, p_score, p_score)
  ON CONFLICT (user_id, activity_date) DO UPDATE SET
    interviews_completed = daily_activity.interviews_completed + 1,
    total_time_seconds = daily_activity.total_time_seconds + p_duration_seconds,
    avg_score_today = ROUND((COALESCE(daily_activity.avg_score_today, 0) * daily_activity.interviews_completed + p_score) / (daily_activity.interviews_completed + 1), 2),
    best_score_today = GREATEST(COALESCE(daily_activity.best_score_today, 0), p_score),
    updated_at = NOW();
END;
$$;

-- Function: Get user stats with computed fields
CREATE OR REPLACE FUNCTION public.get_user_stats(p_user_id UUID)
RETURNS TABLE (
  total_interviews INTEGER,
  total_practice_time_seconds INTEGER,
  avg_score NUMERIC,
  best_score NUMERIC,
  current_streak INTEGER,
  longest_streak INTEGER,
  last_practice_date DATE,
  skill_scores JSONB,
  score_improvement NUMERIC,
  streak_at_risk BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_stats RECORD;
  v_improvement NUMERIC := 0;
  v_at_risk BOOLEAN := FALSE;
BEGIN
  SELECT * INTO v_stats FROM public.user_stats us WHERE us.user_id = p_user_id;
  
  IF NOT FOUND THEN
    RETURN QUERY SELECT 
      0::INTEGER, 0::INTEGER, NULL::NUMERIC, NULL::NUMERIC,
      0::INTEGER, 0::INTEGER, NULL::DATE, '{}'::JSONB, 0::NUMERIC, FALSE;
    RETURN;
  END IF;
  
  -- Calculate score improvement (compare last 5 vs previous 5)
  IF array_length(v_stats.recent_scores, 1) >= 6 THEN
    v_improvement := (
      SELECT AVG(s) FROM unnest(v_stats.recent_scores[array_length(v_stats.recent_scores, 1)-4:]) AS s
    ) - (
      SELECT AVG(s) FROM unnest(v_stats.recent_scores[1:5]) AS s
    );
  END IF;
  
  -- Check if streak is at risk (last practice was yesterday)
  v_at_risk := v_stats.last_practice_date = CURRENT_DATE - INTERVAL '1 day' AND v_stats.current_streak > 0;
  
  RETURN QUERY SELECT
    v_stats.total_interviews,
    v_stats.total_practice_time_seconds,
    v_stats.avg_score,
    v_stats.best_score,
    v_stats.current_streak,
    v_stats.longest_streak,
    v_stats.last_practice_date,
    v_stats.skill_scores,
    ROUND(v_improvement, 2),
    v_at_risk;
END;
$$;

-- Function: Award achievement to user
CREATE OR REPLACE FUNCTION public.award_achievement(p_user_id UUID, p_achievement_code VARCHAR)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_achievement_id UUID;
BEGIN
  SELECT id INTO v_achievement_id FROM public.achievements WHERE code = p_achievement_code AND is_active = TRUE;
  
  IF v_achievement_id IS NULL THEN
    RETURN FALSE;
  END IF;
  
  INSERT INTO public.user_achievements (user_id, achievement_id)
  VALUES (p_user_id, v_achievement_id)
  ON CONFLICT (user_id, achievement_id) DO NOTHING;
  
  RETURN TRUE;
END;
$$;

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================

ALTER TABLE public.user_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;

-- User stats policies
DROP POLICY IF EXISTS "Users can view own stats" ON public.user_stats;
CREATE POLICY "Users can view own stats" ON public.user_stats
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own stats" ON public.user_stats;
CREATE POLICY "Users can update own stats" ON public.user_stats
  FOR ALL USING (auth.uid() = user_id);

-- Daily activity policies
DROP POLICY IF EXISTS "Users can view own activity" ON public.daily_activity;
CREATE POLICY "Users can view own activity" ON public.daily_activity
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own activity" ON public.daily_activity;
CREATE POLICY "Users can manage own activity" ON public.daily_activity
  FOR ALL USING (auth.uid() = user_id);

-- Achievements policies (everyone can view)
DROP POLICY IF EXISTS "Anyone can view achievements" ON public.achievements;
CREATE POLICY "Anyone can view achievements" ON public.achievements
  FOR SELECT USING (TRUE);

-- User achievements policies
DROP POLICY IF EXISTS "Users can view own achievements" ON public.user_achievements;
CREATE POLICY "Users can view own achievements" ON public.user_achievements
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own achievements" ON public.user_achievements;
CREATE POLICY "Users can manage own achievements" ON public.user_achievements
  FOR ALL USING (auth.uid() = user_id);

-- ============================================================================
-- SEED DATA: ACHIEVEMENTS
-- ============================================================================

INSERT INTO public.achievements (code, name, description, icon, category, points, requirement_type, requirement_value, sort_order) VALUES
-- Milestone achievements
('first_interview', 'First Steps', 'Complete your first mock interview', '🎯', 'milestone', 10, 'interviews_count', 1, 1),
('five_interviews', 'Getting Serious', 'Complete 5 mock interviews', '📚', 'milestone', 25, 'interviews_count', 5, 2),
('ten_interviews', 'Dedicated Learner', 'Complete 10 mock interviews', '🎓', 'milestone', 50, 'interviews_count', 10, 3),
('twenty_five_interviews', 'Interview Pro', 'Complete 25 mock interviews', '🏆', 'milestone', 100, 'interviews_count', 25, 4),
('fifty_interviews', 'Interview Master', 'Complete 50 mock interviews', '👑', 'milestone', 200, 'interviews_count', 50, 5),

-- Streak achievements
('three_day_streak', 'Consistency Starter', 'Practice 3 days in a row', '🔥', 'streak', 15, 'streak', 3, 10),
('seven_day_streak', 'Week Warrior', 'Practice 7 days in a row', '⚡', 'streak', 35, 'streak', 7, 11),
('fourteen_day_streak', 'Fortnight Fighter', 'Practice 14 days in a row', '💪', 'streak', 75, 'streak', 14, 12),
('thirty_day_streak', 'Monthly Master', 'Practice 30 days in a row', '🌟', 'streak', 150, 'streak', 30, 13),

-- Performance achievements
('score_seven', 'Good Performance', 'Score 7.0 or higher on an interview', '⭐', 'performance', 20, 'score', 70, 20),
('score_eight', 'Excellent Performance', 'Score 8.0 or higher on an interview', '🌟', 'performance', 40, 'score', 80, 21),
('score_nine', 'Outstanding Performance', 'Score 9.0 or higher on an interview', '💎', 'performance', 75, 'score', 90, 22),
('score_perfect', 'Near Perfection', 'Score 9.5 or higher on an interview', '🏅', 'performance', 100, 'score', 95, 23),

-- Improvement achievements  
('first_improvement', 'Score Climber', 'Improve your average score by 0.5+ points', '📈', 'improvement', 30, 'improvement', 5, 30),
('big_improvement', 'Major Breakthrough', 'Improve your average score by 1+ point', '🚀', 'improvement', 60, 'improvement', 10, 31),

-- Special achievements
('advanced_eight', 'FAANG Ready', 'Score 8+ on an advanced difficulty interview', '🔥', 'special', 100, 'advanced_score', 80, 40),
('one_hour_practice', 'Hour of Power', 'Practice for 1 hour total', '⏰', 'special', 25, 'practice_time', 3600, 41),
('five_hour_practice', 'Dedicated Practitioner', 'Practice for 5 hours total', '🎖️', 'special', 75, 'practice_time', 18000, 42)

ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  points = EXCLUDED.points,
  requirement_type = EXCLUDED.requirement_type,
  requirement_value = EXCLUDED.requirement_value,
  sort_order = EXCLUDED.sort_order;

-- ============================================================================
-- COMMENTS
-- ============================================================================

COMMENT ON TABLE public.user_stats IS 'Aggregated user statistics for dashboard display';
COMMENT ON TABLE public.daily_activity IS 'Per-day activity tracking for streaks and calendar';
COMMENT ON TABLE public.achievements IS 'Achievement/badge definitions';
COMMENT ON TABLE public.user_achievements IS 'Achievements earned by users';
COMMENT ON FUNCTION public.update_user_stats_after_interview IS 'Called after each interview to update stats and streaks';
COMMENT ON FUNCTION public.get_user_stats IS 'Returns user stats with computed fields like streak_at_risk';
