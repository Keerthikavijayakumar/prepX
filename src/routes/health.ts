import { Router } from "express";
import { supabase } from "../config/supabase.js";

const router = Router();

// Health check with database connectivity
router.get("/", async (_req, res) => {
  const health = {
    status: "ok",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    database: {
      connected: false,
      message: "",
    },
  };

  try {
    // Simple query to check database connectivity
    const { error } = await supabase.from("users").select("id").limit(1);

    if (error) {
      health.database.connected = false;
      health.database.message = error.message;
      health.status = "degraded";
    } else {
      health.database.connected = true;
      health.database.message = "Connected";
    }
  } catch (error) {
    health.database.connected = false;
    health.database.message =
      error instanceof Error ? error.message : "Unknown error";
    health.status = "degraded";
  }

  const statusCode = health.status === "ok" ? 200 : 503;
  res.status(statusCode).json(health);
});

export { router as healthRouter };
