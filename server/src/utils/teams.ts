import { createClient } from "@supabase/supabase-js";
import type { Response } from "express";

import asyncHandler from "./asyncHandler";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import { User } from "../models/user.model";
import ApiError from "./apiError";
import { BAD_REQUEST, FORBIDDEN, INTERNAL_SERVER_ERROR, NOT_FOUND, OK, UNAUTHORIZED } from "../constants/status-codes";

const getSupabaseClient = () => {
  const rawUrl = (process.env.SUPABASE_URL || "").trim().replace(/\.supabase\.*$/, ".supabase.co");
  const key = (process.env.SUPABASE_SECRET_KEY || "").trim();
  return createClient(rawUrl, key);
};

const getBucketName = () => (process.env.SUPABASE_BUCKET_NAME || "").trim() || "masc";

const uploadTeamJson = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user?.userID) {
    throw new ApiError(UNAUTHORIZED, "unauthorized to perform this action");
  }

  const user = await User.findById(req.user.userID);

  if (!user) {
    throw new ApiError(NOT_FOUND, "invalid token provided, failed to fetch user");
  }

  const userAuthorised = ["ADMIN", "ORGANIZOR"].includes(user.role);

  if (!userAuthorised) {
    throw new ApiError(FORBIDDEN, "access denied, you are not authorized to perform this action");
  }

  const oldFilePath = "team/team.json";
  const supabase = getSupabaseClient();
  const bucketName = getBucketName();
  const storage = supabase.storage.from(bucketName);

  const { data: existingFiles, error: listError } = await storage.list("team", {
    search: "team.json",
  });

  if (listError) {
    throw new ApiError(INTERNAL_SERVER_ERROR, "Failed to inspect existing team data", "STORAGE_ERROR");
  }

  const fileExists = existingFiles?.some((file) => file.name === "team.json");

  if (fileExists) {
    const { error: deleteError } = await storage.remove([oldFilePath]);

    if (deleteError) {
      throw new ApiError(INTERNAL_SERVER_ERROR, "Failed to update team data", "STORAGE_ERROR");
    }
  }

  const teamData = req.body;

  if (!teamData || typeof teamData !== "object") {
    throw new ApiError(BAD_REQUEST, "Valid team JSON is required");
  }

  const fileName = "team/team.json";

  const { error } = await supabase.storage
    .from(bucketName)
    .upload(fileName, Buffer.from(JSON.stringify(teamData, null, 2)), {
      contentType: "application/json",
      upsert: true,
    });

  if (error) {
    return res.status(500).json({
      message: error.message,
    });
  }

  const { data } = supabase.storage.from(bucketName).getPublicUrl(fileName);

  return res.status(200).json({
    message: "Team JSON updated successfully",
    url: data.publicUrl,
  });
});

const getTeamJson = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const fileName = "team/team.json";
  const supabase = getSupabaseClient();
  const bucketName = getBucketName();

  const { data, error } = await supabase.storage.from(bucketName).download(fileName);

  if (error) {
    return res.status(404).json({
      message: error.message,
    });
  }

  const teamData = JSON.parse(await data.text());

  return res.status(200).json(teamData);
});

export { uploadTeamJson, getTeamJson };
