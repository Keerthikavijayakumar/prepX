import { Router } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { StatsService } from "../services/statsService.js";

const router = Router();

// GET /api/stats/dashboard
router.get("/dashboard", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const dashboardStats = await StatsService.getDashboardStats(userId);
    res.json({ success: true, data: dashboardStats });
  } catch (error) {
    console.error("Error fetching dashboard stats:", error);
    res.status(500).json({ success: false, error: "INTERNAL_ERROR", message: "Failed to fetch dashboard stats" });
  }
});

// GET /api/stats/achievements
router.get("/achievements", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const achievements = await StatsService.getUserAchievements(userId);
    const earnedAchievements = achievements.filter((a) => a.earned_at !== null);
    const totalPoints = earnedAchievements.reduce((sum, a) => sum + a.points, 0);
    res.json({
      success: true,
      data: { achievements, earned_count: earnedAchievements.length, total_count: achievements.length, total_points: totalPoints },
    });
  } catch (error) {
    console.error("Error fetching achievements:", error);
    res.status(500).json({ success: false, error: "INTERNAL_ERROR", message: "Failed to fetch achievements" });
  }
});

// GET /api/stats/score-trend
router.get("/score-trend", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const days = Math.min(Math.max(parseInt(req.query.days as string) || 30, 7), 90);
    const scoreTrend = await StatsService.getScoreTrend(userId, days);
    res.json({ success: true, data: { trend: scoreTrend, days } });
  } catch (error) {
    console.error("Error fetching score trend:", error);
    res.status(500).json({ success: false, error: "INTERNAL_ERROR", message: "Failed to fetch score trend" });
  }
});

// GET /api/stats/activity
router.get("/activity", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const weeks = Math.min(Math.max(parseInt(req.query.weeks as string) || 12, 4), 52);
    const activity = await StatsService.getActivityCalendar(userId, weeks);
    res.json({ success: true, data: { activity, weeks } });
  } catch (error) {
    console.error("Error fetching activity:", error);
    res.status(500).json({ success: false, error: "INTERNAL_ERROR", message: "Failed to fetch activity data" });
  }
});

// POST /api/stats/achievements/notify
router.post("/achievements/notify", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const { achievement_ids } = req.body;
    if (!Array.isArray(achievement_ids)) {
      res.status(400).json({ success: false, error: "INVALID_REQUEST", message: "achievement_ids must be an array" });
      return;
    }
    await StatsService.markAchievementsNotified(userId, achievement_ids);
    res.json({ success: true, message: "Achievements marked as notified" });
  } catch (error) {
    console.error("Error marking achievements as notified:", error);
    res.status(500).json({ success: false, error: "INTERNAL_ERROR", message: "Failed to mark achievements as notified" });
  }
});

// POST /api/stats/check-achievements
router.post("/check-achievements", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const newAchievements = await StatsService.checkAndAwardAchievements(userId);
    res.json({ success: true, data: { new_achievements: newAchievements, count: newAchievements.length } });
  } catch (error) {
    console.error("Error checking achievements:", error);
    res.status(500).json({ success: false, error: "INTERNAL_ERROR", message: "Failed to check achievements" });
  }
});

export default router;
