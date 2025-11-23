import express, { type Application } from "express";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFoundHandler.js";
import { mainRouter } from "./routes/index.js";

const app: Application = express();

// Middleware
app.use(express.json());

// Basic healthcheck endpoint for uptime monitoring and load balancers
app.get("/health", (_req, res) => {
  res.json({ 
    status: "ok",
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
  });
});

// API routes
app.use(mainRouter);

// Fallback 404 handler
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

export { app };
