import { Router, type Request, type Response } from "express";
import { StatsService } from "../services/statsService.js";

const router = Router();

// ============================================================================
// GET /api/stats/dashboard - Get all dashboard stats
// ============================================================================

router.get("/dashboard", async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: "UNAUTHORIZED",
        message: "User not authenticated",
      });
    }

    const dashboardStats = await StatsService.getDashboardStats(userId);

    return res.json({
      success: true,
      data: dashboardStats,
    });
  } catch (error) {
    console.error("Error fetching dashboard stats:", error);
    return res.status(500).json({
      success: false,
      error: "INTERNAL_ERROR",
      message: "Failed to fetch dashboard stats",
    });
  }
});

// ============================================================================
// GET /api/stats/achievements - Get all achievements with earned status
// ============================================================================

router.get("/achievements", async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: "UNAUTHORIZED",
        message: "User not authenticated",
      });
    }

    const achievements = await StatsService.getUserAchievements(userId);
    const earnedAchievements = achievements.filter((a) => a.earned_at !== null);
    const totalPoints = earnedAchievements.reduce((sum, a) => sum + a.points, 0);

    return res.json({
      success: true,
      data: {
        achievements,
        earned_count: earnedAchievements.length,
        total_count: achievements.length,
        total_points: totalPoints,
      },
    });
  } catch (error) {
    console.error("Error fetching achievements:", error);
    return res.status(500).json({
      success: false,
      error: "INTERNAL_ERROR",
      message: "Failed to fetch achievements",
    });
  }
});

// ============================================================================
// GET /api/stats/score-trend - Get score history for chart
// ============================================================================

router.get("/score-trend", async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: "UNAUTHORIZED",
        message: "User not authenticated",
      });
    }

    const days = Math.min(Math.max(parseInt(req.query.days as string) || 30, 7), 90);
    const scoreTrend = await StatsService.getScoreTrend(userId, days);

    return res.json({
      success: true,
      data: {
        trend: scoreTrend,
        days,
      },
    });
  } catch (error) {
    console.error("Error fetching score trend:", error);
    return res.status(500).json({
      success: false,
      error: "INTERNAL_ERROR",
      message: "Failed to fetch score trend",
    });
  }
});

// ============================================================================
// GET /api/stats/activity - Get activity calendar data
// ============================================================================

router.get("/activity", async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: "UNAUTHORIZED",
        message: "User not authenticated",
      });
    }

    const weeks = Math.min(Math.max(parseInt(req.query.weeks as string) || 12, 4), 52);
    const activity = await StatsService.getActivityCalendar(userId, weeks);

    return res.json({
      success: true,
      data: {
        activity,
        weeks,
      },
    });
  } catch (error) {
    console.error("Error fetching activity:", error);
    return res.status(500).json({
      success: false,
      error: "INTERNAL_ERROR",
      message: "Failed to fetch activity data",
    });
  }
});

// ============================================================================
// POST /api/stats/achievements/notify - Mark achievements as notified
// ============================================================================

router.post("/achievements/notify", async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: "UNAUTHORIZED",
        message: "User not authenticated",
      });
    }

    const { achievement_ids } = req.body;

    if (!Array.isArray(achievement_ids)) {
      return res.status(400).json({
        success: false,
        error: "INVALID_REQUEST",
        message: "achievement_ids must be an array",
      });
    }

    await StatsService.markAchievementsNotified(userId, achievement_ids);

    return res.json({
      success: true,
      message: "Achievements marked as notified",
    });
  } catch (error) {
    console.error("Error marking achievements as notified:", error);
    return res.status(500).json({
      success: false,
      error: "INTERNAL_ERROR",
      message: "Failed to mark achievements as notified",
    });
  }
});

// ============================================================================
// POST /api/stats/check-achievements - Manually trigger achievement check
// ============================================================================

router.post("/check-achievements", async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: "UNAUTHORIZED",
        message: "User not authenticated",
      });
    }

    const newAchievements = await StatsService.checkAndAwardAchievements(userId);

    return res.json({
      success: true,
      data: {
        new_achievements: newAchievements,
        count: newAchievements.length,
      },
    });
  } catch (error) {
    console.error("Error checking achievements:", error);
    return res.status(500).json({
      success: false,
      error: "INTERNAL_ERROR",
      message: "Failed to check achievements",
    });
  }
});

export default router;
