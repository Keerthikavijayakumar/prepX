import express, { type Application } from "express";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFoundHandler.js";
import { mainRouter } from "./routes/index.js";
import { createClient } from "@supabase/supabase-js";

const app: Application = express();

// Middleware
app.use(express.json());

// Simple request/response logger
app.use((req, res, next) => {
  const start = Date.now();
  const { method, originalUrl } = req;

  res.on("finish", () => {
    const duration = Date.now() - start;
    const status = res.statusCode;
    console.log(`${method} ${originalUrl} -> ${status} (${duration}ms)`);
  });

  next();
});

// CORS configuration for all environments (local, QA, production)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    console.error(
      "❌ ERROR: FRONTEND_URL environment variable is not set. CORS will be completely restricted."
    );
  }

  // Only allow the exact FRONTEND_URL from environment variables
  // No fallbacks or hardcoded values
  if (origin && frontendUrl && origin === frontendUrl) {
    // Match exact FRONTEND_URL from environment
    res.header("Access-Control-Allow-Origin", origin);
  } else {
    // If no match or no frontendUrl, set a restrictive header
    // This effectively blocks cross-origin requests
    res.header("Access-Control-Allow-Origin", frontendUrl || "");
  }

  // Standard CORS headers
  res.header(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization"
  );
  res.header(
    "Access-Control-Allow-Methods",
    "GET,POST,PUT,PATCH,DELETE,OPTIONS"
  );
  res.header("Access-Control-Allow-Credentials", "true");

  // Handle preflight requests
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

// Create Supabase client
const supabaseUrl = process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const supabase = createClient(supabaseUrl, supabaseKey);

// Root route with comprehensive health check including database status
app.get("/", async (_req, res) => {
  const startTime = Date.now();

  const dbInfo = await (async () => {
    try {
      // OPTIMIZATION: Just run ONE lightweight query.
      // Fetching 1 row is enough to prove the DB is alive and auth works.
      const { data, error } = await supabase
        .from("users")
        .select("id")
        .limit(1); // Extremely fast, no counting needed

      if (error) {
        return { status: "error", message: error.message };
      }

      return {
        status: "healthy",
        connected: true,
        recordFound: data?.length > 0, // Determines if users exist without counting
      };
    } catch (err) {
      return {
        status: "error",
        message: err instanceof Error ? err.message : "Unknown",
      };
    }
  })();

  const responseTime = Date.now() - startTime;

  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    database: dbInfo,
    responseTime: `${responseTime}ms`, // This should now drop to < 300ms (after warm-up)
  });
});

// Basic healthcheck endpoint for uptime monitoring and load balancers
app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
  });
});

// API routes
app.use(mainRouter);

// Fallback 404 handler
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

// Export as both named and default export for compatibility
export { app };
export default app;
