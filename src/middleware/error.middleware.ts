import { Request, Response, NextFunction } from "express";
import logger from "../config/logger";
import { ApiError, sendError } from "../utils/ApiResponse";

export function GlobalExceptionHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof ApiError) {
    return sendError(res, err.message, err.statusCode, err.details);
  }

  if (err.name === "ValidationError") {
    return sendError(res, "Validation failed", 400, err.message);
  }

  if (err.name === "CastError") {
    return sendError(res, "Invalid resource ID", 400);
  }

  if ((err as { code?: number }).code === 11000) {
    return sendError(res, "Duplicate entry already exists", 409);
  }

  logger.error(err);
  return sendError(res, err.message || "Internal Server Error", 500);
}
