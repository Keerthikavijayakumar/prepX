# Supabase Migrations

Complete database schema and migrations for TalentFlow AI Interview Platform.

## 📁 Structure

```
supabase/
├── migrations/
│   ├── 20241214000001_initial_schema.sql    # Complete baseline schema
│   └── 20241214000002_add_agent_fields.sql  # AI agent fields
├── config.toml                               # Supabase CLI configuration
└── README.md                                 # This file
```



## 🗄️ Database Schema

### Tables

1. **`users`** - User profiles (extends auth.users)
   - Basic user information
   - Resume reference
   - Completed interviews counter

2. **`resumes`** - Resume storage and parsing
   - File storage URLs
   - AI-parsed resume data (JSONB)
   - Parsing status tracking

3. **`interview_sessions`** - AI interview sessions
   - LiveKit room integration
   - Interview configuration (type, role, duration)
   - Agent metadata (for reconnection)
   - Full conversation transcript (JSONB)
   - Scoring and analysis

4. **`api_rate_limits`** - API rate limiting
   - Per-user, per-endpoint tracking
   - Sliding window implementation

5. **`active_interviews_capacity`** - Capacity tracking
   - Global active session monitoring

### Key Features

✅ **Row Level Security (RLS)** - All tables secured  
✅ **Auto-updating timestamps** - Triggers for updated_at  
✅ **Rate limiting** - Function-based rate limit checks  
✅ **Session management** - Auto-timeout expired sessions  
✅ **Agent support** - Metadata and transcript storage  

## 🚀 Quick Start

### Option 1: Supabase Dashboard (Easiest)

1. Go to https://supabase.com/dashboard
2. Select your project
3. Click **SQL Editor** → **New Query**
4. Run migrations in order:
   - Copy `20241214000001_initial_schema.sql` → Run
   - Copy `20241214000002_add_agent_fields.sql` → Run

### Option 2: Supabase CLI

```bash
# Install Supabase CLI
brew install supabase/tap/supabase
# or
npm install -g supabase

# Login
supabase login

# Link your project
supabase link --project-ref YOUR_PROJECT_REF

# Push all migrations
supabase db push

# Or apply specific migration
supabase migration up
```

### Option 3: Local Development

```bash
# Start local Supabase
supabase start

# Apply migrations
supabase db reset

# Stop local Supabase
supabase stop
```

## 📋 Migration Details

### Migration 1: Initial Schema (20241214000001)

Creates the complete baseline schema:

**Tables:**
- users
- resumes
- interview_sessions
- api_rate_limits
- active_interviews_capacity

**Functions:**
- `check_rate_limit()` - Rate limiting logic
- `cleanup_error_sessions()` - Cleanup old error sessions
- `increment_completed_interviews()` - Update user stats
- `update_updated_at_column()` - Auto-update timestamps

**Triggers:**
- Auto-update `updated_at` on resumes
- Auto-update `updated_at` on interview_sessions

**RLS Policies:**
- Users can only access their own data
- Service role has full access

### Migration 2: Agent Fields (20241214000002)

Adds AI agent support:

**New Columns:**
- `duration_minutes` - Interview duration (15 or 30)
- `interview_type` - technical/behavioral/mixed
- `target_role` - Target job role
- `target_company` - Target company (optional)
- `job_description` - JD for tailored questions
- `interview_config` - Additional config (JSONB)
- `agent_metadata` - Agent state for reconnection (JSONB)
- `transcript` - Full conversation (JSONB array)
- `error_message` - Error tracking

**New Indexes:**
- GIN indexes on JSONB columns (transcript, agent_metadata)
- Indexes on interview_type, target_role, duration_minutes

**New Functions:**
- `get_active_sessions_count()` - Capacity management
- `user_has_active_session()` - Check user status
- `auto_complete_expired_sessions()` - Auto-timeout

**New Triggers:**
- Auto-update `server_end_time` when duration changes
- Auto-increment completed interviews on completion

## 🔍 Verification

After running migrations, verify:

```sql
-- Check all tables exist
SELECT table_name 
FROM information_schema.tables 
WHERE table_schema = 'public'
ORDER BY table_name;

-- Check interview_sessions columns
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' 
  AND table_name = 'interview_sessions'
ORDER BY ordinal_position;

-- Check indexes
SELECT indexname, indexdef
FROM pg_indexes
WHERE tablename = 'interview_sessions'
ORDER BY indexname;

-- Check functions
SELECT routine_name, routine_type
FROM information_schema.routines
WHERE routine_schema = 'public'
ORDER BY routine_name;
```

## 🔄 Rolling Back

If you need to rollback:

```bash
# Using Supabase CLI
supabase migration down

# Or manually in SQL Editor
DROP TABLE IF EXISTS public.active_interviews_capacity CASCADE;
DROP TABLE IF EXISTS public.api_rate_limits CASCADE;
DROP TABLE IF EXISTS public.interview_sessions CASCADE;
DROP TABLE IF EXISTS public.resumes CASCADE;
DROP TABLE IF EXISTS public.users CASCADE;
```

⚠️ **Warning:** This will delete all data!

## 🆕 Creating New Migrations

```bash
# Create a new migration file
supabase migration new your_migration_name

# This creates: supabase/migrations/TIMESTAMP_your_migration_name.sql

# Edit the file, then apply
supabase db push
```

## 🔐 Environment Setup

After migrations, set up your environment:

### Backend (.env)
```bash
# Supabase
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# Internal API (for agent)
INTERNAL_API_KEY=your_generated_key  # openssl rand -base64 32
```

### Agent (.env)
```bash
BACKEND_URL=http://localhost:3001/api
INTERNAL_API_KEY=your_generated_key  # Same as backend
```

## 📊 Schema Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                     Database Schema                          │
└─────────────────────────────────────────────────────────────┘

auth.users (Supabase Auth)
    ↓
users (extends auth.users)
    ├── resume_id → resumes
    └── completed_interviews_count
    
resumes
    ├── user_id → auth.users
    ├── storage_url (Supabase Storage)
    └── parsed_data (JSONB)
    
interview_sessions
    ├── user_id → auth.users
    ├── livekit_room_name (LiveKit)
    ├── interview_config (JSONB)
    ├── agent_metadata (JSONB)
    ├── transcript (JSONB array)
    └── score_overall, summary
    
api_rate_limits
    └── user_id → users
```

## 🧪 Testing

Test your migrations:

```sql
-- Test user creation
INSERT INTO users (id, name, email)
VALUES (auth.uid(), 'Test User', 'test@example.com');

-- Test interview session creation
INSERT INTO interview_sessions (
  id, user_id, livekit_room_name, 
  duration_minutes, interview_type, target_role,
  server_end_time
)
VALUES (
  'test_session_1',
  auth.uid(),
  'interview_test_session_1',
  30,
  'technical',
  'Software Engineer',
  NOW() + INTERVAL '30 minutes'
);

-- Test rate limiting
SELECT check_rate_limit(
  auth.uid(),
  '/api/test',
  10,
  60
);

-- Test active session check
SELECT user_has_active_session(auth.uid());

-- Test session count
SELECT get_active_sessions_count();
```

## 📚 Additional Resources

- [Supabase CLI Docs](https://supabase.com/docs/guides/cli)
- [Supabase Migrations Guide](https://supabase.com/docs/guides/cli/local-development#database-migrations)
- [PostgreSQL Documentation](https://www.postgresql.org/docs/)

## 🆘 Troubleshooting

### Migration fails with "relation already exists"

✅ **Solution:** Migrations use `IF NOT EXISTS`, safe to ignore

### Permission denied errors

❌ **Solution:** Use service role key in Supabase dashboard

### RLS blocking queries

❌ **Solution:** Ensure you're authenticated or using service role

### Foreign key constraint violations

❌ **Solution:** Check that referenced tables exist first

## 📝 Changelog

### 2024-12-14
- ✅ Initial schema migration
- ✅ AI agent fields migration
- ✅ Complete RLS policies
- ✅ Rate limiting functions
- ✅ Auto-timeout triggers

---

**Need help?** Check the main `MIGRATION_GUIDE.md` or `AGENT_API_DOCS.md`
