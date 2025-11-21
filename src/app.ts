import express, { type Application } from "express";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFoundHandler.js";

const app: Application = express();

app.use(express.json());

// Basic healthcheck endpoint for uptime monitoring and load balancers
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Fallback 404 handler (kept even though only /health exists for now)
app.use(notFoundHandler);

// Centralized error handler
app.use(errorHandler);

export { app };
