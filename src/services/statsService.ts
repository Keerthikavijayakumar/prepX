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
   * Get user stats using database function
   */
  static async getUserStats(userId: string): Promise<UserStats> {
    const { data, error } = await supabase.rpc("get_user_stats", {
      p_user_id: userId,
    });

    if (error) {
      console.error("Error fetching user stats:", error);
      return this.getDefaultStats();
    }

    if (!data || data.length === 0) {
      return this.getDefaultStats();
    }

    const row = data[0];
    return {
      total_interviews: row.total_interviews || 0,
      total_practice_time_seconds: row.total_practice_time_seconds || 0,
      avg_score: row.avg_score,
      best_score: row.best_score,
      current_streak: row.current_streak || 0,
      longest_streak: row.longest_streak || 0,
      last_practice_date: row.last_practice_date,
      skill_scores: row.skill_scores || {},
      score_improvement: row.score_improvement || 0,
      streak_at_risk: row.streak_at_risk || false,
    };
  }

  /**
   * Update stats after interview completion
   */
  static async updateStatsAfterInterview(
    userId: string,
    score: number,
    durationSeconds: number,
    skillScores: SkillScores = {}
  ): Promise<void> {
    const { error } = await supabase.rpc("update_user_stats_after_interview", {
      p_user_id: userId,
      p_score: score,
      p_duration_seconds: durationSeconds,
      p_skill_scores: skillScores,
    });

    if (error) {
      console.error("Error updating user stats:", error);
      throw new Error("Failed to update user stats");
    }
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
   * Award achievement to user
   */
  private static async awardAchievement(
    userId: string,
    achievementCode: string
  ): Promise<boolean> {
    const { data, error } = await supabase.rpc("award_achievement", {
      p_user_id: userId,
      p_achievement_code: achievementCode,
    });

    if (error) {
      console.error("Error awarding achievement:", error);
      return false;
    }

    return data === true;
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
