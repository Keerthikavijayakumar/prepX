import express, { type Application } from "express";
import resumeRouter from "./routes/resume.js";

const app: Application = express();

app.use(express.json());

// API Routes
app.use("/api/resume", resumeRouter);

export { app };
