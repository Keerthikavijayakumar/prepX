import express, { type Application } from "express";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFoundHandler.js";
import { mainRouter } from "./routes/index.js";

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

// CORS configuration for both development and production.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowedOrigins = [
    // Development origins
    /^http:\/\/localhost:\d+$/,
    /^http:\/\/127\.0\.0\.1:\d+$/,
    // Production origins - update with your actual domains
    /^https:\/\/.*\.vercel\.app$/,
    /^https:\/\/panelroom\.vercel\.app$/,
    /^https:\/\/panelroom-fe\.vercel\.app$/,
    // Add your custom domain if you have one
    // "https://yourdomain.com"
  ];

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
      // Default fallback for non-allowed origins
      res.header(
        "Access-Control-Allow-Origin",
        "https://panelroom-fe.vercel.app"
      );
    }
  } else {
    // Default fallback for direct access or non-browser tools
    res.header(
      "Access-Control-Allow-Origin",
      "https://panelroom-fe.vercel.app"
    );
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
