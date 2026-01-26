# Stale Session Detector - Cron Job Setup

## Overview
The stale session detector runs every 5 minutes to mark crashed agent sessions. It detects two scenarios:
1. **Agent crashed mid-interview**: Last heartbeat > 3 minutes old
2. **Agent never started**: No heartbeat received and session > 5 minutes old

## Setup Options

### Option 1: Supabase Cron (Recommended for Production)

Supabase Edge Functions support scheduled invocations via pg_cron. Follow these steps:

#### 1. Create Edge Function
```bash
cd panelroom-be
npx supabase functions new stale-session-detector
```

#### 2. Implement Edge Function
Create `supabase/functions/stale-session-detector/index.ts`:

```typescript
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const HEARTBEAT_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes
const SESSION_START_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes

Deno.serve(async (req) => {
  const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  )

  const now = new Date()
  const heartbeatCutoff = new Date(now.getTime() - HEARTBEAT_TIMEOUT_MS)
  const sessionStartCutoff = new Date(now.getTime() - SESSION_START_TIMEOUT_MS)

  console.log('[StaleDetector] Running stale session check...')

  // Find stale sessions
  const { data: staleSessions, error: fetchError } = await supabaseClient
    .from('interview_sessions')
    .select('id, last_heartbeat, created_at, current_section, elapsed_time')
    .eq('status', 'active')
    .or(
      `last_heartbeat.lt.${heartbeatCutoff.toISOString()},and(last_heartbeat.is.null,created_at.lt.${sessionStartCutoff.toISOString()})`
    )

  if (fetchError) {
    console.error('[StaleDetector] Error:', fetchError)
    return new Response(JSON.stringify({ error: fetchError.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  if (!staleSessions || staleSessions.length === 0) {
    console.log('[StaleDetector] No stale sessions found')
    return new Response(JSON.stringify({ staleCount: 0 }), {
      headers: { 'Content-Type': 'application/json' },
    })
  }

  // Mark as crashed
  const sessionIds = staleSessions.map((s) => s.id)
  const { error: updateError } = await supabaseClient
    .from('interview_sessions')
    .update({
      status: 'crashed',
      agent_status: 'crashed',
      disconnection_reason: 'HEARTBEAT_TIMEOUT',
      ended_at: now.toISOString(),
    })
    .in('id', sessionIds)

  if (updateError) {
    console.error('[StaleDetector] Update error:', updateError)
    return new Response(JSON.stringify({ error: updateError.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  console.log(`[StaleDetector] Marked ${sessionIds.length} sessions as crashed`)

  return new Response(
    JSON.stringify({
      staleCount: sessionIds.length,
      markedAsCrashed: sessionIds,
    }),
    { headers: { 'Content-Type': 'application/json' } }
  )
})
```

#### 3. Deploy Edge Function
```bash
npx supabase functions deploy stale-session-detector
```

#### 4. Create Cron Schedule
In Supabase SQL Editor, run:

```sql
-- Create pg_cron extension if not exists
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Schedule function to run every 5 minutes
SELECT cron.schedule(
  'detect-stale-sessions',
  '*/5 * * * *',  -- Every 5 minutes
  $$
  SELECT
    net.http_post(
      url:='https://<your-project-ref>.supabase.co/functions/v1/stale-session-detector',
      headers:='{"Content-Type": "application/json", "Authorization": "Bearer ' || current_setting('app.settings.service_role_key') || '"}'::jsonb
    );
  $$
);
```

**Replace** `<your-project-ref>` with your Supabase project reference.

#### 5. Verify Cron Job
```sql
-- List all cron jobs
SELECT * FROM cron.job;

-- View cron job execution history
SELECT * FROM cron.job_run_details ORDER BY start_time DESC LIMIT 10;
```

---

### Option 2: External Cron (Vercel Cron, GitHub Actions, etc.)

If not using Supabase cron, add an admin endpoint to the Express backend:

#### 1. Create Admin Route
Add to `panelroom-be/src/routes/index.ts`:

```typescript
import { Router } from "express";
import { detectStaleSessions } from "../services/staleSessionDetector.js";

const router = Router();

// Admin endpoint for cron job (protect with API key)
router.post("/admin/detect-stale-sessions", async (req, res) => {
  const authHeader = req.headers["authorization"];
  const adminKey = process.env.ADMIN_API_KEY;

  if (!authHeader || authHeader !== `Bearer ${adminKey}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const result = await detectStaleSessions();
    res.json(result);
  } catch (err) {
    console.error("[Admin] Stale detection error:", err);
    res.status(500).json({ error: "Internal error" });
  }
});
```

#### 2. Schedule with Vercel Cron
Create `vercel.json`:

```json
{
  "crons": [{
    "path": "/admin/detect-stale-sessions",
    "schedule": "*/5 * * * *"
  }]
}
```

#### 3. Or Use GitHub Actions
Create `.github/workflows/stale-detector.yml`:

```yaml
name: Stale Session Detector
on:
  schedule:
    - cron: '*/5 * * * *'  # Every 5 minutes
  workflow_dispatch:  # Manual trigger

jobs:
  detect:
    runs-on: ubuntu-latest
    steps:
      - name: Call Stale Detector Endpoint
        run: |
          curl -X POST https://api.panelroom.io/admin/detect-stale-sessions \
            -H "Authorization: Bearer ${{ secrets.ADMIN_API_KEY }}" \
            -H "Content-Type: application/json"
```

---

## Environment Variables

Add to your backend `.env`:

```bash
# For Express admin endpoint
ADMIN_API_KEY=your-secure-random-key-here

# For Supabase Edge Function
# (already set via Supabase dashboard)
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

---

## Testing

### Manual Trigger (Supabase Edge Function)
```bash
curl -X POST https://<project-ref>.supabase.co/functions/v1/stale-session-detector \
  -H "Authorization: Bearer <service-role-key>"
```

### Manual Trigger (Express Admin Endpoint)
```bash
curl -X POST https://api.panelroom.io/admin/detect-stale-sessions \
  -H "Authorization: Bearer <admin-api-key>"
```

### Verify Detection
```sql
-- Check for crashed sessions
SELECT id, status, agent_status, disconnection_reason, last_heartbeat, ended_at
FROM interview_sessions
WHERE status = 'crashed'
ORDER BY ended_at DESC
LIMIT 10;
```

---

## Monitoring

### Check Cron Job Logs (Supabase)
```sql
SELECT * FROM cron.job_run_details 
WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'detect-stale-sessions')
ORDER BY start_time DESC 
LIMIT 20;
```

### Alert on High Crash Rate
If > 20% of sessions crash, investigate agent stability:

```sql
SELECT 
  status,
  COUNT(*) as count,
  ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 2) as percentage
FROM interview_sessions
WHERE created_at > NOW() - INTERVAL '24 hours'
GROUP BY status
ORDER BY count DESC;
```

---

## Production Checklist

- [ ] Database migration applied (002_add_heartbeat_columns.sql)
- [ ] Heartbeat endpoint deployed (/api/agent/heartbeat)
- [ ] Stale detector function deployed
- [ ] Cron schedule created (every 5 minutes)
- [ ] ADMIN_API_KEY or service role key secured
- [ ] Monitoring dashboard shows heartbeats
- [ ] Test manual trigger works
- [ ] Alert configured for high crash rates
