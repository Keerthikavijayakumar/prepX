-- Add completion_percentage column to resumes table
ALTER TABLE resumes 
ADD COLUMN IF NOT EXISTS completion_percentage INTEGER DEFAULT 0 CHECK (completion_percentage >= 0 AND completion_percentage <= 100);

-- Add comment to the column
COMMENT ON COLUMN resumes.completion_percentage IS 'Profile completion percentage (0-100)';

-- Create index for faster queries on completion percentage
CREATE INDEX IF NOT EXISTS idx_resumes_completion_percentage ON resumes(completion_percentage);
