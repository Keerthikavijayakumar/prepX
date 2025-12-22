-- Migration: Add profile_data column to users table
-- This separates user profile data from resume data
-- Profile data is stored in users table, resume data in resumes table

-- Add profile_data column to store user's editable profile
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_data JSONB;

-- Add profile_last_updated timestamp
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_last_updated TIMESTAMP DEFAULT NOW();

-- Add profile_completion_percentage
ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_completion_percentage INTEGER DEFAULT 0;

-- Create index for faster queries on profile_data
CREATE INDEX IF NOT EXISTS idx_users_profile_data ON users USING GIN (profile_data);

-- Add comment explaining the separation
COMMENT ON COLUMN users.profile_data IS 'User profile data (editable) - separate from resume data in resumes table';
COMMENT ON COLUMN users.profile_last_updated IS 'Last time the user profile was updated';
COMMENT ON COLUMN users.profile_completion_percentage IS 'Profile completion percentage (0-100)';
