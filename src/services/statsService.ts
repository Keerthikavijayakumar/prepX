import { supabase } from "../config/supabase.js";

// ============================================================================
// Types
// ============================================================================

export interface UserStats {
  total_interviews: number;
  total_practice_time_seconds: number;
  avg_score: number | null;
  best_score: number | null;
  current_streak: number;
  longest_streak: number;
  last_practice_date: string | null;
  skill_scores: SkillScores;
  score_improvement: number;
  streak_at_risk: boolean;
}

export interface SkillScores {
  communication?: number;
  technical?: number;
  problem_solving?: number;
}

export interface DailyActivity {
  activity_date: string;
  interviews_completed: number;
  total_time_seconds: number;
  avg_score_today: number | null;
}

export interface Achievement {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  category: "milestone" | "streak" | "performance" | "improvement" | "special";
  points: number;
  requirement_type: string;
  requirement_value: number;
}

export interface UserAchievement extends Achievement {
  earned_at: string | null;
  notified: boolean;
}

export interface ScoreTrendPoint {
  date: string;
  score: number;
  interview_id?: string;
}

export interface DashboardStats {
  stats: UserStats;
  recent_achievements: UserAchievement[];
  unnotified_achievements: UserAchievement[];
  total_achievement_points: number;
}

// ============================================================================
// Stats Service
// ============================================================================

export class StatsService {
  /**
   * Get dashboard stats for a user
   */
  static async getDashboardStats(userId: string): Promise<DashboardStats> {
    const [stats, achievements] = await Promise.all([
      this.getUserStats(userId),
      this.getUserAchievements(userId),
    ]);

    const earnedAchievements = achievements.filter((a) => a.earned_at !== null);
    const recentAchievements = earnedAchievements
      .sort((a, b) => new Date(b.earned_at!).getTime() - new Date(a.earned_at!).getTime())
      .slice(0, 5);

    const unnotifiedAchievements = earnedAchievements.filter((a) => !a.notified);
    const totalPoints = earnedAchievements.reduce((sum, a) => sum + a.points, 0);

    return {
      stats,
      recent_achievements: recentAchievements,
      unnotified_achievements: unnotifiedAchievements,
      total_achievement_points: totalPoints,
    };
  }

  /**
   * Get user stats directly from table
   */
  static async getUserStats(userId: string): Promise<UserStats> {
    const { data, error } = await supabase
      .from("user_stats")
      .select("*")
      .eq("user_id", userId)
      .single();

    if (error || !data) {
      // Return default stats if no record exists
      return this.getDefaultStats();
    }

    // Calculate streak_at_risk: true if last practice was yesterday and streak > 0
    const lastPractice = data.last_practice_date ? new Date(data.last_practice_date) : null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    
    const streakAtRisk = lastPractice && data.current_streak > 0 && 
      lastPractice.toDateString() === yesterday.toDateString();

    return {
      total_interviews: data.total_interviews || 0,
      total_practice_time_seconds: data.total_practice_time_seconds || 0,
      avg_score: data.avg_score,
      best_score: data.best_score,
      current_streak: data.current_streak || 0,
      longest_streak: data.longest_streak || 0,
      last_practice_date: data.last_practice_date,
      skill_scores: data.skill_scores || {},
      score_improvement: data.score_improvement || 0,
      streak_at_risk: streakAtRisk || false,
    };
  }

  /**
   * Update stats after interview completion - calculates from all interview sessions
   */
  static async updateStatsAfterInterview(
    userId: string,
    _score: number,
    _durationSeconds: number,
    _skillScores: SkillScores = {}
  ): Promise<void> {
    console.log(`[Stats] Recalculating stats for user ${userId} from all interviews`);

    // Fetch ALL completed interviews for this user
    const { data: interviews, error: fetchError } = await supabase
      .from("interview_sessions")
      .select("id, score_overall, started_at, ended_at, actual_duration_seconds, feedback_details")
      .eq("user_id", userId)
      .eq("status", "completed")
      .order("started_at", { ascending: true });

    if (fetchError) {
      console.error("[Stats] Error fetching interviews:", fetchError);
      throw new Error(`Failed to fetch interviews: ${fetchError.message}`);
    }

    if (!interviews || interviews.length === 0) {
      console.log("[Stats] No completed interviews found");
      return;
    }

    // Calculate stats from all interviews
    let totalPracticeTimeSeconds = 0;
    let totalScore = 0;
    let scoredInterviews = 0;
    let bestScore = 0;
    const mergedSkillScores: SkillScores = {};

    for (const interview of interviews) {
      // Use stored actual_duration_seconds if available, otherwise calculate from timestamps
      if (interview.actual_duration_seconds) {
        totalPracticeTimeSeconds += interview.actual_duration_seconds;
      } else if (interview.started_at && interview.ended_at) {
        const startTime = new Date(interview.started_at).getTime();
        const endTime = new Date(interview.ended_at).getTime();
        const calculatedDuration = Math.floor((endTime - startTime) / 1000);
        totalPracticeTimeSeconds += calculatedDuration;
      }

      // Accumulate scores (only count interviews with a score)
      if (interview.score_overall !== null && interview.score_overall !== undefined) {
        totalScore += interview.score_overall;
        scoredInterviews++;
        bestScore = Math.max(bestScore, interview.score_overall);
      }

      // Merge skill scores from feedback_details
      const details = interview.feedback_details as { skill_scores?: SkillScores } | null;
      if (details?.skill_scores) {
        Object.assign(mergedSkillScores, details.skill_scores);
      }
    }

    const totalInterviews = interviews.length;
    const avgScore = scoredInterviews > 0 ? totalScore / scoredInterviews : 0;

    // Calculate streak from interview dates
    const interviewDates = interviews
      .map(i => i.started_at ? new Date(i.started_at).toISOString().split("T")[0] : null)
      .filter((d): d is string => d !== null);
    
    const uniqueDates = [...new Set(interviewDates)].sort();
    
    let currentStreak = 0;
    let longestStreak = 0;
    let tempStreak = 1;
    
    for (let i = 1; i < uniqueDates.length; i++) {
      const prevDateStr = uniqueDates[i - 1];
      const currDateStr = uniqueDates[i];
      if (!prevDateStr || !currDateStr) continue;
      const prevDate = new Date(prevDateStr);
      const currDate = new Date(currDateStr);
      const diffDays = Math.floor((currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
      
      if (diffDays === 1) {
        tempStreak++;
      } else {
        longestStreak = Math.max(longestStreak, tempStreak);
        tempStreak = 1;
      }
    }
    longestStreak = Math.max(longestStreak, tempStreak);

    // Check if streak is current (practiced today or yesterday)
    const today = new Date().toISOString().split("T")[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split("T")[0];
    const lastPracticeDate = uniqueDates[uniqueDates.length - 1];
    
    if (lastPracticeDate === today || lastPracticeDate === yesterday) {
      currentStreak = tempStreak;
    } else {
      currentStreak = 0; // Streak broken
    }

    // Calculate improvement (latest score vs first score)
    const firstScoredInterview = interviews.find(i => i.score_overall !== null);
    const lastScoredInterview = [...interviews].reverse().find(i => i.score_overall !== null);
    const scoreImprovement = (lastScoredInterview?.score_overall ?? 0) - (firstScoredInterview?.score_overall ?? 0);

    // Upsert user_stats
    const { error: statsError } = await supabase
      .from("user_stats")
      .upsert({
        user_id: userId,
        total_interviews: totalInterviews,
        total_practice_time_seconds: totalPracticeTimeSeconds,
        avg_score: Math.round(avgScore * 100) / 100,
        best_score: bestScore,
        current_streak: currentStreak,
        longest_streak: longestStreak,
        last_practice_date: lastPracticeDate,
        skill_scores: mergedSkillScores,
        score_improvement: Math.round(scoreImprovement * 100) / 100,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });

    if (statsError) {
      console.error("[Stats] Error updating user_stats:", statsError);
      throw new Error(`Failed to update user stats: ${statsError.message}`);
    }

    // Update daily_activity for today
    const todayInterviews = interviews.filter(i => 
      i.started_at && new Date(i.started_at).toISOString().split("T")[0] === today
    );

    if (todayInterviews.length > 0) {
      let dailyTime = 0;
      let dailyScore = 0;
      let dailyScored = 0;

      for (const interview of todayInterviews) {
        // Use stored actual_duration_seconds if available
        if (interview.actual_duration_seconds) {
          dailyTime += interview.actual_duration_seconds;
        } else if (interview.started_at && interview.ended_at) {
          const startTime = new Date(interview.started_at).getTime();
          const endTime = new Date(interview.ended_at).getTime();
          dailyTime += Math.floor((endTime - startTime) / 1000);
        }
        if (interview.score_overall !== null) {
          dailyScore += interview.score_overall;
          dailyScored++;
        }
      }

      const dailyAvgScore = dailyScored > 0 ? dailyScore / dailyScored : 0;

      const { error: dailyError } = await supabase
        .from("daily_activity")
        .upsert({
          user_id: userId,
          activity_date: today,
          interviews_completed: todayInterviews.length,
          total_time_seconds: dailyTime,
          avg_score_today: Math.round(dailyAvgScore * 100) / 100,
        }, { onConflict: "user_id,activity_date" });

      if (dailyError) {
        console.error("[Stats] Error updating daily_activity:", dailyError);
      }
    }

    console.log(`[Stats] ✅ Updated from ${totalInterviews} interviews: time=${Math.round(totalPracticeTimeSeconds/60)}min, avg=${avgScore.toFixed(1)}, streak=${currentStreak}`);
  }

  /**
   * Get all achievements with user's earned status
   */
  static async getUserAchievements(userId: string): Promise<UserAchievement[]> {
    const { data: achievements, error: achievementsError } = await supabase
      .from("achievements")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (achievementsError) {
      console.error("Error fetching achievements:", achievementsError);
      return [];
    }

    const { data: userAchievements, error: userError } = await supabase
      .from("user_achievements")
      .select("achievement_id, earned_at, notified")
      .eq("user_id", userId);

    if (userError) {
      console.error("Error fetching user achievements:", userError);
    }

    const earnedMap = new Map(
      (userAchievements || []).map((ua) => [
        ua.achievement_id,
        { earned_at: ua.earned_at, notified: ua.notified },
      ])
    );

    return (achievements || []).map((a) => ({
      ...a,
      earned_at: earnedMap.get(a.id)?.earned_at || null,
      notified: earnedMap.get(a.id)?.notified || false,
    }));
  }

  /**
   * Get score trend data
   */
  static async getScoreTrend(
    userId: string,
    days: number = 30
  ): Promise<ScoreTrendPoint[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const { data, error } = await supabase
      .from("interview_sessions")
      .select("id, started_at, score_overall")
      .eq("user_id", userId)
      .not("score_overall", "is", null)
      .gte("started_at", startDate.toISOString())
      .order("started_at", { ascending: true });

    if (error) {
      console.error("Error fetching score trend:", error);
      return [];
    }

    return (data || []).map((session) => {
      const dateStr = new Date(session.started_at).toISOString().split("T")[0];
      return {
        date: dateStr || "",
        score: Number(session.score_overall),
        interview_id: session.id,
      };
    });
  }

  /**
   * Get activity calendar data
   */
  static async getActivityCalendar(
    userId: string,
    weeks: number = 12
  ): Promise<DailyActivity[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - weeks * 7);

    const { data, error } = await supabase
      .from("daily_activity")
      .select("activity_date, interviews_completed, total_time_seconds, avg_score_today")
      .eq("user_id", userId)
      .gte("activity_date", startDate.toISOString().split("T")[0])
      .order("activity_date", { ascending: true });

    if (error) {
      console.error("Error fetching activity calendar:", error);
      return [];
    }

    return data || [];
  }

  /**
   * Mark achievements as notified
   */
  static async markAchievementsNotified(
    userId: string,
    achievementIds: string[]
  ): Promise<void> {
    if (achievementIds.length === 0) return;

    const { error } = await supabase
      .from("user_achievements")
      .update({ notified: true })
      .eq("user_id", userId)
      .in("achievement_id", achievementIds);

    if (error) {
      console.error("Error marking achievements as notified:", error);
    }
  }

  /**
   * Check and award achievements based on current stats
   */
  static async checkAndAwardAchievements(
    userId: string
  ): Promise<Achievement[]> {
    const [stats, achievements, userAchievements] = await Promise.all([
      this.getUserStats(userId),
      this.getAllAchievements(),
      this.getUserAchievementIds(userId),
    ]);

    const earnedIds = new Set(userAchievements);
    const newlyEarned: Achievement[] = [];

    for (const achievement of achievements) {
      if (earnedIds.has(achievement.id)) continue;

      const earned = this.checkAchievementRequirement(achievement, stats);
      if (earned) {
        const awarded = await this.awardAchievement(userId, achievement.code);
        if (awarded) {
          newlyEarned.push(achievement);
        }
      }
    }

    return newlyEarned;
  }

  /**
   * Check if achievement requirement is met
   */
  private static checkAchievementRequirement(
    achievement: Achievement,
    stats: UserStats
  ): boolean {
    const { requirement_type, requirement_value } = achievement;

    switch (requirement_type) {
      case "interviews_count":
        return stats.total_interviews >= requirement_value;

      case "streak":
        return stats.current_streak >= requirement_value;

      case "score":
        return (stats.best_score || 0) * 10 >= requirement_value;

      case "improvement":
        return stats.score_improvement * 10 >= requirement_value;

      case "practice_time":
        return stats.total_practice_time_seconds >= requirement_value;

      default:
        return false;
    }
  }

  /**
   * Award achievement to user (direct insert)
   */
  private static async awardAchievement(
    userId: string,
    achievementCode: string
  ): Promise<boolean> {
    // Get achievement ID from code
    const { data: achievement, error: fetchError } = await supabase
      .from("achievements")
      .select("id")
      .eq("code", achievementCode)
      .single();

    if (fetchError || !achievement) {
      console.error("Error finding achievement:", fetchError);
      return false;
    }

    // Insert user_achievement (ignore if already exists)
    const { error } = await supabase
      .from("user_achievements")
      .upsert({
        user_id: userId,
        achievement_id: achievement.id,
        earned_at: new Date().toISOString(),
        notified: false,
      }, { onConflict: "user_id,achievement_id", ignoreDuplicates: true });

    if (error) {
      console.error("Error awarding achievement:", error);
      return false;
    }

    return true;
  }

  /**
   * Get all active achievements
   */
  private static async getAllAchievements(): Promise<Achievement[]> {
    const { data, error } = await supabase
      .from("achievements")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error) {
      console.error("Error fetching all achievements:", error);
      return [];
    }

    return data || [];
  }

  /**
   * Get user's earned achievement IDs
   */
  private static async getUserAchievementIds(userId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from("user_achievements")
      .select("achievement_id")
      .eq("user_id", userId);

    if (error) {
      console.error("Error fetching user achievement IDs:", error);
      return [];
    }

    return (data || []).map((ua) => ua.achievement_id);
  }

  /**
   * Get default stats for new users
   */
  private static getDefaultStats(): UserStats {
    return {
      total_interviews: 0,
      total_practice_time_seconds: 0,
      avg_score: null,
      best_score: null,
      current_streak: 0,
      longest_streak: 0,
      last_practice_date: null,
      skill_scores: {},
      score_improvement: 0,
      streak_at_risk: false,
    };
  }

}
