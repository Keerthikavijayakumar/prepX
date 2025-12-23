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
  const environment = process.env.NODE_ENV || "development";
  const frontendUrl = process.env.FRONTEND_URL;

  // Define allowed origins based on environment
  const allowedOrigins = [
    // Development origins (always allowed for easier local testing)
    /^http:\/\/localhost:\d+$/,
    /^http:\/\/127\.0\.0\.1:\d+$/,

    // QA and Production origins
    /^https:\/\/.*\.vercel\.app$/,
    "https://qa-panelroom.vercel.app",
    "https://panelroom.io",
    "https://www.panelroom.io",
  ];

  // If FRONTEND_URL is set in environment, add it to allowed origins
  if (frontendUrl) {
    allowedOrigins.push(frontendUrl);
  }

  // Check if the origin is allowed
  if (origin) {
    const isAllowed = allowedOrigins.some((pattern) => {
      return typeof pattern === "string"
        ? pattern === origin
        : pattern.test(origin);
    });

    if (isAllowed) {
      res.header("Access-Control-Allow-Origin", origin);
    } else {
      // Default fallback based on environment
      if (environment === "production") {
        res.header("Access-Control-Allow-Origin", "https://panelroom.io");
      } else if (environment === "qa") {
        res.header(
          "Access-Control-Allow-Origin",
          "https://qa-panelroom.vercel.app"
        );
      } else {
        // Development fallback
        res.header("Access-Control-Allow-Origin", "http://localhost:3000");
      }
    }
  } else {
    // Default fallback for direct access or non-browser tools based on environment
    if (environment === "production") {
      res.header("Access-Control-Allow-Origin", "https://panelroom.io");
    } else if (environment === "qa") {
      res.header(
        "Access-Control-Allow-Origin",
        "https://qa-panelroom.vercel.app"
      );
    } else {
      // Development fallback
      res.header("Access-Control-Allow-Origin", "http://localhost:3000");
    }
  }

  res.header(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization"
  );
  res.header(
    "Access-Control-Allow-Methods",
    "GET,POST,PUT,PATCH,DELETE,OPTIONS"
  );
  res.header("Access-Control-Allow-Credentials", "true");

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

  // Execute the database check
  const dbInfo = await (async () => {
    try {
      // Check database connectivity by querying the users table
      const { count, error: countError } = await supabase
        .from("users")
        .select("*", { count: "exact", head: true });

      // Also try to fetch the first user to verify data access
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("id, created_at")
        .limit(1);

      if (countError || userError) {
        return {
          status: "error",
          error: countError?.message || userError?.message,
          connection: supabaseUrl ? "configured" : "not configured",
          usersThere: null,
        };
      } else {
        return {
          status: "healthy",
          error: null,
          connection: supabaseUrl ? "configured" : "not configured",
          usersThere: userData && userData.length > 0 ? "Yes" : "No",
        };
      }
    } catch (error) {
      return {
        status: "error",
        error:
          error instanceof Error ? error.message : "Unknown database error",
        connection: supabaseUrl ? "configured" : "not configured",
        usersThere: null,
      };
    }
  })();

  const responseTime = Date.now() - startTime;

  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
    version: process.env.npm_package_version || "1.0.0",
    database: dbInfo,
    uptime: process.uptime().toFixed(2) + "s",
    memory: {
      usage: Math.round(process.memoryUsage().rss / 1024 / 1024) + "MB",
      heapTotal:
        Math.round(process.memoryUsage().heapTotal / 1024 / 1024) + "MB",
      heapUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + "MB",
    },
    responseTime: `${responseTime}ms`,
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
