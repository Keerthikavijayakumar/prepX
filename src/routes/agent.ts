import { Router } from 'express';
import type { Request, Response } from 'express';
import { requireAgentAuth, logAgentAccess } from '../middleware/agentAuth.js';
import { supabase } from '../config/supabase.js';

const router = Router();

// Apply agent authentication and logging to all routes
router.use(requireAgentAuth);
router.use(logAgentAccess);

/**
 * GET /agent/sessions/:sessionId
 * Fetch interview session data including configuration and agent metadata.
 * Used by agent on startup to get interview context.
 */
router.get('/sessions/:sessionId', async (req: Request, res: Response) => {
  const { sessionId } = req.params;

  try {
    // Fetch session with interview config
    const { data: session, error } = await supabase
      .from('interview_sessions')
      .select(`
        id,
        user_id,
        livekit_room_name,
        status,
        duration_minutes,
        interview_type,
        target_role,
        target_company,
        job_description,
        interview_config,
        agent_metadata,
        start_time,
        server_end_time,
        created_at
      `)
      .eq('id', sessionId)
      .single();

    if (error || !session) {
      return res.status(404).json({
        message: 'Interview session not found',
        code: 'SESSION_NOT_FOUND',
      });
    }

    // Check if session is active
    if (session.status === 'completed') {
      return res.status(403).json({
        message: 'Interview session already completed',
        code: 'SESSION_COMPLETED',
      });
    }

    if (session.status === 'failed' || session.status === 'abandoned') {
      return res.status(403).json({
        message: `Interview session ${session.status}`,
        code: `SESSION_${session.status.toUpperCase()}`,
      });
    }

    // Build interview config
    const interviewConfig = {
      interview_type: session.interview_type,
      duration_minutes: session.duration_minutes,
      target_role: session.target_role,
      target_company: session.target_company,
      job_description: session.job_description,
      ...session.interview_config,
    };

    res.json({
      session_id: session.id,
      user_id: session.user_id,
      room_name: session.livekit_room_name,
      status: session.status,
      interview_config: interviewConfig,
      agent_metadata: session.agent_metadata || {},
      start_time: session.start_time,
      server_end_time: session.server_end_time,
    });
  } catch (error) {
    console.error('[AgentAPI] Error fetching session data:', error);
    res.status(500).json({
      message: 'Failed to fetch session data',
      code: 'FETCH_SESSION_ERROR',
    });
  }
});

/**
 * GET /agent/resumes/:userId
 * Fetch user's resume data for interview context.
 */
router.get('/resumes/:userId', async (req: Request, res: Response) => {
  const { userId } = req.params;

  try {
    const { data: resume, error } = await supabase
      .from('resumes')
      .select('id, user_id, parsed_data, updated_at')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .single();

    if (error || !resume) {
      return res.status(404).json({
        message: 'Resume not found',
        code: 'RESUME_NOT_FOUND',
      });
    }

    res.json({
      user_id: resume.user_id,
      parsed_data: resume.parsed_data || {},
      updated_at: resume.updated_at,
    });
  } catch (error) {
    console.error('[AgentAPI] Error fetching resume:', error);
    res.status(500).json({
      message: 'Failed to fetch resume',
      code: 'FETCH_RESUME_ERROR',
    });
  }
});

/**
 * PATCH /agent/sessions/:sessionId/metadata
 * Save agent metadata (state) for reconnection support.
 */
router.patch('/sessions/:sessionId/metadata', async (req: Request, res: Response) => {
  const { sessionId } = req.params;
  const { agent_metadata } = req.body;

  if (!agent_metadata || typeof agent_metadata !== 'object') {
    return res.status(400).json({
      message: 'Invalid agent_metadata. Must be an object.',
      code: 'INVALID_METADATA',
    });
  }

  try {
    // Update agent metadata
    const { data, error } = await supabase
      .from('interview_sessions')
      .update({
        agent_metadata,
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .select('id')
      .single();

    if (error || !data) {
      return res.status(404).json({
        message: 'Interview session not found',
        code: 'SESSION_NOT_FOUND',
      });
    }

    res.json({
      success: true,
      session_id: sessionId,
      message: 'Agent metadata saved successfully',
    });
  } catch (error) {
    console.error('[AgentAPI] Error saving agent metadata:', error);
    res.status(500).json({
      message: 'Failed to save agent metadata',
      code: 'SAVE_METADATA_ERROR',
    });
  }
});

/**
 * POST /agent/sessions/:sessionId/transcript
 * Save conversation transcript.
 * Called periodically during interview and on completion.
 */
router.post('/sessions/:sessionId/transcript', async (req: Request, res: Response) => {
  const { sessionId } = req.params;
  const { transcript } = req.body;

  if (!Array.isArray(transcript)) {
    return res.status(400).json({
      message: 'Invalid transcript. Must be an array.',
      code: 'INVALID_TRANSCRIPT',
    });
  }

  try {
    // Update transcript
    const { data, error } = await supabase
      .from('interview_sessions')
      .update({
        transcript,
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .select('id')
      .single();

    if (error || !data) {
      return res.status(404).json({
        message: 'Interview session not found',
        code: 'SESSION_NOT_FOUND',
      });
    }

    res.json({
      success: true,
      session_id: sessionId,
      message_count: transcript.length,
      message: 'Transcript saved successfully',
    });
  } catch (error) {
    console.error('[AgentAPI] Error saving transcript:', error);
    res.status(500).json({
      message: 'Failed to save transcript',
      code: 'SAVE_TRANSCRIPT_ERROR',
    });
  }
});

/**
 * PATCH /agent/sessions/:sessionId/status
 * Update session status (e.g., 'abandoned', 'failed').
 * Used by agent to mark sessions that end abnormally.
 */
router.patch('/sessions/:sessionId/status', async (req: Request, res: Response) => {
  const { sessionId } = req.params;
  const { status, error_message } = req.body;

  const validStatuses = ['active', 'completed', 'failed', 'abandoned'];
  if (!status || !validStatuses.includes(status)) {
    return res.status(400).json({
      message: `Invalid status. Must be one of: ${validStatuses.join(', ')}`,
      code: 'INVALID_STATUS',
    });
  }

  try {
    const updateData: any = {
      status,
      updated_at: new Date().toISOString(),
    };

    if (error_message) {
      updateData.error_message = error_message;
    }

    const { data, error } = await supabase
      .from('interview_sessions')
      .update(updateData)
      .eq('id', sessionId)
      .select('id, status')
      .single();

    if (error || !data) {
      return res.status(404).json({
        message: 'Interview session not found',
        code: 'SESSION_NOT_FOUND',
      });
    }

    res.json({
      success: true,
      session_id: sessionId,
      status: data.status,
      message: 'Session status updated successfully',
    });
  } catch (error) {
    console.error('[AgentAPI] Error updating session status:', error);
    res.status(500).json({
      message: 'Failed to update session status',
      code: 'UPDATE_STATUS_ERROR',
    });
  }
});

export default router;
