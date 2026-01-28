/**
 * Stale Session Detector
 * 
 * Detects and marks sessions as "crashed" when agent heartbeat stops
 * Run this as a cron job every 5 minutes
 * 
 * Detection logic:
 * - If session is "active" AND last_heartbeat is > 3 minutes old, mark as crashed
 * - If session is "active" AND no heartbeat ever received AND created > 5 minutes ago, mark as crashed
 */

import { supabase } from "../config/supabase.js";

const HEARTBEAT_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes
const SESSION_START_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

export async function detectStaleSessions(): Promise<{
  staleCount: number;
  markedAsCrashed: string[];
}> {
  const now = new Date();
  const heartbeatCutoff = new Date(now.getTime() - HEARTBEAT_TIMEOUT_MS);
  const sessionStartCutoff = new Date(now.getTime() - SESSION_START_TIMEOUT_MS);

  console.log("[StaleDetector] Running stale session check...");

  try {
    // Find stale sessions (two cases):
    // 1. Has heartbeat but it's old (agent crashed mid-interview)
    // 2. No heartbeat and session is old (agent never started)
    const { data: staleSessions, error: fetchError } = await supabase
      .from("interview_sessions")
      .select("id, last_heartbeat, created_at, current_section, elapsed_time")
      .eq("status", "active")
      .or(
        `last_heartbeat.lt.${heartbeatCutoff.toISOString()},and(last_heartbeat.is.null,created_at.lt.${sessionStartCutoff.toISOString()})`
      );

    if (fetchError) {
      console.error("[StaleDetector] Error fetching stale sessions:", fetchError);
      throw fetchError;
    }

    if (!staleSessions || staleSessions.length === 0) {
      console.log("[StaleDetector] No stale sessions found");
      return { staleCount: 0, markedAsCrashed: [] };
    }

    console.log(`[StaleDetector] Found ${staleSessions.length} stale session(s)`);

    // Mark all as crashed
    const sessionIds = staleSessions.map((s) => s.id);
    const { error: updateError } = await supabase
      .from("interview_sessions")
      .update({
        status: "crashed",
        agent_status: "crashed",
        disconnection_reason: "HEARTBEAT_TIMEOUT",
        ended_at: now.toISOString(),
      })
      .in("id", sessionIds);

    if (updateError) {
      console.error("[StaleDetector] Error marking sessions as crashed:", updateError);
      throw updateError;
    }

    console.log(
      `[StaleDetector] Marked ${sessionIds.length} session(s) as crashed:`,
      sessionIds
    );

    return {
      staleCount: sessionIds.length,
      markedAsCrashed: sessionIds,
    };
  } catch (err) {
    console.error("[StaleDetector] Stale session detection failed:", err);
    throw err;
  }
}

/**
 * Manual trigger endpoint (for testing or admin use)
 */
export async function runStaleDetectorManually(): Promise<void> {
  console.log("[StaleDetector] Manual trigger...");
  const result = await detectStaleSessions();
  console.log("[StaleDetector] Manual run complete:", result);
}
