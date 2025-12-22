-- Migration: Fix rate limit function overloading issue
-- Date: 2024-12-22
-- Description: Resolves function overloading conflict between text and varchar parameter types

-- First, drop both versions of the function
DROP FUNCTION IF EXISTS public.check_rate_limit(UUID, VARCHAR, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.check_rate_limit(UUID, TEXT, INTEGER, INTEGER);

-- Recreate the function with a single, consistent parameter type (VARCHAR)
CREATE OR REPLACE FUNCTION public.check_rate_limit(
  p_user_id UUID,
  p_endpoint VARCHAR,
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_window_start TIMESTAMPTZ;
  v_current_count INTEGER;
BEGIN
  -- Calculate window start time
  v_window_start := date_trunc('minute', NOW()) -
    (EXTRACT(EPOCH FROM date_trunc('minute', NOW()))::INTEGER % p_window_seconds || ' seconds')::INTERVAL;

  -- Insert or update rate limit record
  INSERT INTO api_rate_limits (user_id, endpoint, window_start, request_count)
  VALUES (p_user_id, p_endpoint, v_window_start, 1)
  ON CONFLICT (user_id, endpoint, window_start)
  DO UPDATE SET request_count = api_rate_limits.request_count + 1
  RETURNING request_count INTO v_current_count;

  -- Return true if under limit
  RETURN v_current_count <= p_max_requests;
END;
$$;

-- Add comment to the function
COMMENT ON FUNCTION public.check_rate_limit(UUID, VARCHAR, INTEGER, INTEGER) IS 
  'Checks if a user has exceeded their rate limit for a specific endpoint';
