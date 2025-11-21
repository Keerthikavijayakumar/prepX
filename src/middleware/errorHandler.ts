import type { ErrorRequestHandler } from "express";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err);

  if (res.headersSent) {
    return;
  }

  const status = (err as { status?: number }).status ?? 500;
  const message =
    (err as { message?: string }).message ?? "Internal Server Error";

  res.status(status).json({
    success: false,
    message,
  });
};
