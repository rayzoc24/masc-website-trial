import { type ErrorRequestHandler } from "express";
import logger from "../utils/logger";
import {
  BAD_REQUEST,
  CONFLICT,
  FORBIDDEN,
  INTERNAL_SERVER_ERROR,
  NOT_FOUND,
  SERVICE_UNAVAILABLE,
  TOO_MANY_REQUESTS,
  UNAUTHORIZED,
  UNPROCESSABLE_CONTENT,
} from "../constants/status-codes";
import ApiError from "../utils/apiError";
import { z } from "zod";
import { JsonWebTokenError, TokenExpiredError } from "jsonwebtoken";
import mongoose from "mongoose";
import { MongoServerError } from "mongodb";

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const requestId = (req as any).id || (req.headers["x-request-id"] as string) || crypto.randomUUID();
  const isDev = process.env.STATUS === "DEV";

  let statusCode = INTERNAL_SERVER_ERROR;
  let code = "INTERNAL_SERVER_ERROR";
  let message = "An unexpected server error occurred. Please try again.";
  let details: any[] | undefined = undefined;

  // 1. Zod Validation Error -> 422
  if (err instanceof z.ZodError) {
    statusCode = UNPROCESSABLE_CONTENT;
    code = "VALIDATION_ERROR";
    message = "Validation failed. Please check your input.";
    details = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
  }
  // 1b. Entity too large (payload limit exceeded) -> 413
  else if ((err as any).type === "entity.too.large" || (err as any).status === 413) {
    statusCode = 413 as any;
    code = "PAYLOAD_TOO_LARGE";
    message = "Request payload exceeds size limit";
  }
  // 1c. Multer error (file upload size / field limit)
  else if ((err as any).name === "MulterError" || (err as any).code === "LIMIT_FILE_SIZE") {
    statusCode = (err as any).code === "LIMIT_FILE_SIZE" ? (413 as any) : BAD_REQUEST;
    code = (err as any).code === "LIMIT_FILE_SIZE" ? "FILE_TOO_LARGE" : "UPLOAD_ERROR";
    message = (err as any).code === "LIMIT_FILE_SIZE" ? "File size exceeds limit (max 10MB)" : "File upload error";
  }
  // 2. Mongoose Validation Error -> 422
  else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = UNPROCESSABLE_CONTENT;
    code = "VALIDATION_ERROR";
    message = "Validation failed. Please check the provided values.";
    details = Object.values(err.errors).map((e: any) => ({
      path: e.path,
      message: e.message,
    }));
  }
  // 3. Mongoose Cast Error (Invalid ObjectId / type) -> 400
  else if (err instanceof mongoose.Error.CastError) {
    statusCode = BAD_REQUEST;
    code = "INVALID_ID_FORMAT";
    message = "Invalid ID format";
  }
  // 4. Duplicate Key Error (E11000) -> 409
  else if (err instanceof MongoServerError && err.code === 11000) {
    statusCode = CONFLICT;
    code = "DUPLICATE_KEY";
    const rawField = Object.keys(err.keyValue || {})[0] || "field";
    const displayField = rawField === "moodleID" ? "Moodle ID" : rawField;
    message = `This ${displayField} is already registered`;
  }
  // 5. JWT Token Expired -> 401
  else if (err instanceof TokenExpiredError) {
    statusCode = UNAUTHORIZED;
    code = "TOKEN_EXPIRED";
    message = "Your session has expired. Please log in again.";
  }
  // 6. JWT Invalid / Malformed / Alg none -> 401
  else if (err instanceof JsonWebTokenError) {
    statusCode = UNAUTHORIZED;
    code = "TOKEN_INVALID";
    message = "Invalid authentication token.";
  }
  // 7. Malformed JSON Body -> 400
  else if (err instanceof SyntaxError && "body" in err) {
    statusCode = BAD_REQUEST;
    code = "MALFORMED_JSON";
    message = "Malformed JSON in request body";
  }
  // 8. Custom ApiError
  else if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    details = err.details;

    if (err.errorCode) {
      code = err.errorCode;
    } else {
      switch (err.statusCode) {
        case BAD_REQUEST:
          code = "BAD_REQUEST";
          break;
        case UNAUTHORIZED:
          code = "UNAUTHORIZED";
          break;
        case FORBIDDEN:
          code = "FORBIDDEN";
          break;
        case NOT_FOUND:
          code = "NOT_FOUND";
          break;
        case CONFLICT:
          code = "CONFLICT";
          break;
        case UNPROCESSABLE_CONTENT:
          code = "VALIDATION_ERROR";
          break;
        case TOO_MANY_REQUESTS:
          code = "TOO_MANY_REQUESTS";
          break;
        case SERVICE_UNAVAILABLE:
          code = "SERVICE_UNAVAILABLE";
          break;
        default:
          code = "INTERNAL_SERVER_ERROR";
      }
    }
  }
  // 9. Database disconnected or unavailable -> 503
  else if (
    mongoose.connection.readyState !== 1 ||
    (err.name && err.name.includes("MongoNetworkError")) ||
    (err.message && err.message.toLowerCase().includes("topology was destroyed"))
  ) {
    statusCode = SERVICE_UNAVAILABLE;
    code = "SERVICE_UNAVAILABLE";
    message = "Database service is currently unavailable. Please try again shortly.";
  }
  // 10. Default unexpected error
  else {
    statusCode = INTERNAL_SERVER_ERROR;
    code = "INTERNAL_SERVER_ERROR";
    message = isDev
      ? err.message || "Internal Server Error"
      : `Something went wrong on our side. Reference: ${requestId}`;
  }

  // Server-side logging with Request ID
  logger.error({
    requestId,
    method: req.method,
    path: req.path,
    statusCode,
    code,
    message: err.message,
    ...(isDev ? { stack: err.stack } : {}),
  });

  const responseBody: any = {
    success: false,
    message,
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
    },
    requestId,
  };

  if (isDev && statusCode === INTERNAL_SERVER_ERROR) {
    responseBody.debug = {
      originalError: err.message,
      stack: err.stack,
    };
  }

  res.setHeader("x-request-id", requestId);
  res.status(statusCode).json(responseBody);
};
