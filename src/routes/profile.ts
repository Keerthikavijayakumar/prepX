import { Router } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { supabase } from "../config/supabase.js";
import { calculateProfileCompletion, validateProfile, getMissingProfileItems } from "../utils/profileUtils.js";

const router = Router();

// GET /api/profile - Get user's current profile
router.get(
  "/",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ success: false, error: "Unauthorized" });
        return;
      }

      const { data: userRow, error: userError } = await supabase
        .from("users")
        .select("profile_data, profile_completion_percentage, profile_last_updated")
        .eq("id", user.id)
        .single();

      if (userError) {
        console.error("Failed to fetch user profile:", userError);
        res.status(500).json({ success: false, error: "Failed to fetch profile" });
        return;
      }

      if (!userRow?.profile_data) {
        res.status(404).json({ success: false, error: "Profile not found" });
        return;
      }

      const missingItems = getMissingProfileItems(userRow.profile_data);

      res.status(200).json({
        success: true,
        profile: userRow.profile_data,
        completion_percentage: userRow.profile_completion_percentage || 0,
        last_updated: userRow.profile_last_updated,
        missing_items: missingItems
      });
    } catch (error) {
      console.error("Profile fetch error:", error);
      res.status(500).json({ success: false, error: "Failed to fetch profile" });
    }
  }
);

// PUT /api/profile - Update user's profile
router.put(
  "/",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ success: false, error: "Unauthorized" });
        return;
      }

      const body = req.body as { profile?: any; completion_percentage?: number; editing_section?: string } | undefined;
      if (!body?.profile) {
        res.status(400).json({ success: false, error: "profile payload is required" });
        return;
      }

      // Validate profile data (section-specific if editing_section is provided)
      const validation = validateProfile(body.profile, body.editing_section);
      if (!validation.valid) {
        res.status(400).json({
          success: false,
          error: "Validation failed",
          validation_errors: validation.errors
        });
        return;
      }

      // Calculate completion percentage and missing items
      const completionPercentage = calculateProfileCompletion(body.profile);
      const missingItems = getMissingProfileItems(body.profile);

      // Update profile data in users table
      const { data: updatedUser, error: updateError } = await supabase
        .from("users")
        .update({
          profile_data: body.profile,
          profile_completion_percentage: completionPercentage,
          profile_last_updated: new Date().toISOString()
        })
        .eq("id", user.id)
        .select()
        .single();

      if (updateError || !updatedUser) {
        console.error("Failed to update profile:", updateError);
        res.status(500).json({ success: false, error: "Failed to update profile" });
        return;
      }

      res.status(200).json({
        success: true,
        message: "Profile updated successfully",
        profile: updatedUser.profile_data,
        completion_percentage: completionPercentage,
        missing_items: missingItems
      });
    } catch (error) {
      console.error("Profile update error:", error);
      res.status(500).json({ success: false, error: "Failed to update profile" });
    }
  }
);

export { router as profileRouter };
