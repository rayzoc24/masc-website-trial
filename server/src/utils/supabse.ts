import { createClient } from "@supabase/supabase-js";
import multer from "multer";
import type { Request, Response } from "express";
import { BAD_REQUEST, FORBIDDEN, NOT_FOUND, OK, UNAUTHORIZED } from "../constants/status-codes";
import ApiError from "./apiError";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import { User } from "../models/user.model";
import asyncHandler from "./asyncHandler";

const getSupabaseClient = () => {
  const rawUrl = (process.env.SUPABASE_URL || "").trim().replace(/\.supabase\.*$/, ".supabase.co");
  const key = (process.env.SUPABASE_SECRET_KEY || "").trim();
  return createClient(rawUrl, key);
};

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const getBucketName = () => (process.env.SUPABASE_BUCKET_NAME || "").trim() || "masc";

const uploadImage = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const { path } = req.body;

  if (!req.user || !req.user.userID) throw new ApiError(UNAUTHORIZED, "unauthorized to perform this action");
  const { userID } = req.user;

  if (!userID) throw new ApiError(UNAUTHORIZED, "Bad request, userID is missing");

  // check if authenticated user is in the organization
  const user = await User.findById(userID);
  if (!user) throw new ApiError(NOT_FOUND, "invalid token provided, failed to fetch user");

  const userAuthorised = ["ADMIN", "ORGANIZOR"].includes(user.role);
  if (!userAuthorised) throw new ApiError(FORBIDDEN, "access denied, you are not authorized to perform this action");

  if (!req.file) {
    throw new ApiError(BAD_REQUEST, "Image file is required");
  }

  // Sanitize path against directory traversal
  const sanitizedPath = (path ? String(path).replace(/[^a-zA-Z0-9_-]/g, "") : "misc") || "misc";
  const sanitizedOriginalName = (req.file.originalname || "image.png").replace(/[^a-zA-Z0-9._-]/g, "_");
  const fileName = `${sanitizedPath}/${crypto.randomUUID()}-${sanitizedOriginalName}`;

  const supabase = getSupabaseClient();
  const bucketName = getBucketName();

  const { error } = await supabase.storage
    .from(bucketName)
    .upload(fileName, req.file.buffer, {
      contentType: req.file.mimetype,
      upsert: false,
    });

  if (error) {
    console.error("Supabase storage upload error:", error);
    throw new ApiError(500, "Image upload failed. Please try again.", "UPLOAD_FAILED");
  }

  const { data } = supabase.storage.from(bucketName).getPublicUrl(fileName);

  return res.status(OK).json({
    url: data.publicUrl,
  });
});

export default uploadImage;
