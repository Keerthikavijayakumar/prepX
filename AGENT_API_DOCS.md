# Agent API Documentation

Internal API endpoints for the Python AI interview agent. All endpoints are under `/api/agent/` and require `INTERNAL_API_KEY` authentication.

## Authentication

All agent endpoints require the `INTERNAL_API_KEY` in the Authorization header:

```http
Authorization: Bearer <INTERNAL_API_KEY>
```

### Security Features

- **Timing-safe comparison** - Prevents timing attacks
- **Request logging** - All agent API calls are logged
- **Rate limiting** - Prevents abuse (100 req/min per IP)
- **Session validation** - Verifies session exists and is active

## Endpoints

### 1. Get Session Data

Fetch interview session configuration and agent metadata.

**Endpoint:** `GET /api/agent/sessions/:sessionId`

**Response:**
```json
{
  "session_id": "uuid",
  "user_id": "uuid",
  "room_name": "interview_uuid",
  "status": "active",
  "interview_config": {
    "interview_type": "technical",
    "duration_minutes": 30,
    "target_role": "Software Engineer",
    "target_company": "Google",
    "job_description": "..."
  },
  "agent_metadata": {
    "topics_covered": ["React", "System Design"],
    "questions_asked": 5,
    "depth_per_topic": {"React": 3, "System Design": 2}
  },
  "start_time": "2024-01-15T10:00:00Z",
  "server_end_time": "2024-01-15T10:30:00Z"
}
```

**Error Codes:**
- `SESSION_NOT_FOUND` - Session doesn't exist
- `SESSION_COMPLETED` - Session already completed
- `SESSION_FAILED` - Session failed
- `SESSION_ABANDONED` - Session abandoned

---

### 2. Get Resume Data

Fetch user's resume data for interview context.

**Endpoint:** `GET /api/agent/resumes/:userId`

**Response:**
```json
{
  "user_id": "uuid",
  "parsed_data": {
    "skills": ["React", "Node.js", "Python"],
    "experience": [
      {
        "title": "Senior Engineer",
        "company": "Tech Corp",
        "duration": "2 years",
        "responsibilities": ["..."]
      }
    ],
    "projects": [
      {
        "name": "E-commerce Platform",
        "description": "...",
        "technologies": ["React", "Node.js"]
      }
    ],
    "education": [...]
  },
  "updated_at": "2024-01-15T09:00:00Z"
}
```

**Error Codes:**
- `RESUME_NOT_FOUND` - Resume doesn't exist

---

### 3. Save Agent Metadata

Save agent state for reconnection support.

**Endpoint:** `PATCH /api/agent/sessions/:sessionId/metadata`

**Request Body:**
```json
{
  "agent_metadata": {
    "topics_covered": ["React", "System Design"],
    "questions_asked": 5,
    "depth_per_topic": {
      "React": 3,
      "System Design": 2
    },
    "total_messages": 10
  }
}
```

**Response:**
```json
{
  "success": true,
  "session_id": "uuid",
  "message": "Agent metadata saved successfully"
}
```

**Error Codes:**
- `INVALID_METADATA` - Metadata is not an object
- `SESSION_NOT_FOUND` - Session doesn't exist

---

### 4. Save Transcript

Save conversation transcript (called periodically and on completion).

**Endpoint:** `POST /api/agent/sessions/:sessionId/transcript`

**Request Body:**
```json
{
  "transcript": [
    {
      "timestamp": 1702500000.123,
      "speaker": "agent",
      "text": "Tell me about your React experience."
    },
    {
      "timestamp": 1702500015.456,
      "speaker": "user",
      "text": "I've been using React for 3 years...",
      "participant_id": "user_123"
    }
  ]
}
```

**Response:**
```json
{
  "success": true,
  "session_id": "uuid",
  "message_count": 2,
  "message": "Transcript saved successfully"
}
```

**Error Codes:**
- `INVALID_TRANSCRIPT` - Transcript is not an array
- `SESSION_NOT_FOUND` - Session doesn't exist

---

### 5. Update Session Status

Update session status (for abnormal endings).

**Endpoint:** `PATCH /api/agent/sessions/:sessionId/status`

**Request Body:**
```json
{
  "status": "abandoned",
  "error_message": "User inactive for 5 minutes"
}
```

**Valid Statuses:**
- `active` - Interview in progress
- `completed` - Interview completed normally
- `failed` - Interview failed (agent error)
- `abandoned` - User abandoned (inactivity)

**Response:**
```json
{
  "success": true,
  "session_id": "uuid",
  "status": "abandoned",
  "message": "Session status updated successfully"
}
```

**Error Codes:**
- `INVALID_STATUS` - Status not in valid list
- `SESSION_NOT_FOUND` - Session doesn't exist

---

## Database Schema

### interview_sessions Table

New columns added:

```sql
-- Interview configuration
interview_type TEXT DEFAULT 'mixed'
  CHECK (interview_type IN ('technical', 'behavioral', 'mixed'))
target_role TEXT
target_company TEXT
job_description TEXT
interview_config JSONB DEFAULT '{}'::jsonb

-- Agent state (for reconnection)
agent_metadata JSONB DEFAULT '{}'::jsonb

-- Conversation transcript
transcript JSONB DEFAULT '[]'::jsonb

-- Error tracking
error_message TEXT
```

### Indexes

```sql
-- GIN indexes for JSONB queries
CREATE INDEX idx_interview_sessions_transcript 
  ON interview_sessions USING GIN (transcript);

CREATE INDEX idx_interview_sessions_agent_metadata 
  ON interview_sessions USING GIN (agent_metadata);

-- Regular indexes
CREATE INDEX idx_interview_sessions_interview_type 
  ON interview_sessions (interview_type);

CREATE INDEX idx_interview_sessions_target_role 
  ON interview_sessions (target_role);
```

---

## Setup

### 1. Generate Internal API Key

```bash
# Generate a secure 32-byte key
openssl rand -base64 32

# Output example:
# 8xK9mP3vQ7wN2jL5hF6gD4sA1zX0cV8bY7tR6eW5qU4=
```

### 2. Add to Environment

**Backend (.env):**
```bash
INTERNAL_API_KEY=8xK9mP3vQ7wN2jL5hF6gD4sA1zX0cV8bY7tR6eW5qU4=
```

**Python Agent (.env.local):**
```bash
INTERNAL_API_KEY=8xK9mP3vQ7wN2jL5hF6gD4sA1zX0cV8bY7tR6eW5qU4=
BACKEND_URL=http://localhost:3001/api
```

⚠️ **Important:** Use the **same** key in both services!

### 3. Run Database Migration

```bash
# Using psql
psql -U postgres -d talentflow -f migrations/add_interview_session_fields.sql

# Or using Supabase CLI
supabase db push
```

### 4. Restart Backend

```bash
npm run dev
```

---

## Testing

### Test Authentication

```bash
# Should return 401 Unauthorized
curl -X GET http://localhost:3001/api/agent/sessions/test

# Should work (replace with your key)
curl -X GET http://localhost:3001/api/agent/sessions/test \
  -H "Authorization: Bearer YOUR_INTERNAL_API_KEY"
```

### Test Session Data

```bash
# Create a session first via frontend, then:
curl -X GET http://localhost:3001/api/agent/sessions/SESSION_ID \
  -H "Authorization: Bearer YOUR_INTERNAL_API_KEY"
```

### Test Transcript Save

```bash
curl -X POST http://localhost:3001/api/agent/sessions/SESSION_ID/transcript \
  -H "Authorization: Bearer YOUR_INTERNAL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "transcript": [
      {
        "timestamp": 1702500000.123,
        "speaker": "agent",
        "text": "Hello!"
      }
    ]
  }'
```

---

## Security Best Practices

### 1. Key Rotation

Rotate `INTERNAL_API_KEY` every 90 days:

```bash
# Generate new key
NEW_KEY=$(openssl rand -base64 32)

# Update both services
echo "INTERNAL_API_KEY=$NEW_KEY" >> backend/.env
echo "INTERNAL_API_KEY=$NEW_KEY" >> agent/.env.local

# Restart both services
```

### 2. Network Security

- Deploy agent and backend in same VPC/private network
- Use HTTPS/TLS for all API communication
- Restrict backend internal endpoints to agent's IP (firewall rules)

### 3. Rate Limiting

Add rate limiting to internal endpoints:

```typescript
import rateLimit from 'express-rate-limit';

const internalApiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 100, // 100 requests per minute
  message: 'Too many requests from this IP',
});

router.use('/agent/*', internalApiLimiter);
```

### 4. Monitoring

Log all agent API access:

```typescript
// Automatically logged by logAgentAccess middleware
console.log('[AgentAPI] Request', {
  timestamp: new Date().toISOString(),
  method: req.method,
  path: req.path,
  sessionId: req.params.sessionId,
  ip: req.ip,
});
```

---

## Error Handling

### Common Errors

**401 Unauthorized:**
- Missing Authorization header
- Invalid API key
- Key mismatch between agent and backend

**404 Not Found:**
- Session doesn't exist
- Resume doesn't exist
- User doesn't exist

**403 Forbidden:**
- Session already completed
- Session failed or abandoned

**400 Bad Request:**
- Invalid metadata format
- Invalid transcript format
- Invalid status value

**500 Internal Server Error:**
- Database error
- Server configuration error

### Debugging

```bash
# Check backend logs
npm run dev

# Check agent logs
tail -f logs/agent.log

# Verify API key matches
echo $INTERNAL_API_KEY  # In backend
echo $INTERNAL_API_KEY  # In agent
```

---

## API Client (Python)

The Python agent uses `BackendAPIClient` class:

```python
from src.api_client import BackendAPIClient

# Initialize
api_client = BackendAPIClient(
    base_url='http://localhost:3001/api',
    api_key='your_internal_api_key'
)

# Fetch session data
session_data = await api_client.get_session_data(session_id)

# Fetch resume
resume_data = await api_client.get_resume_data(user_id)

# Save metadata
await api_client.save_agent_metadata(session_id, metadata)

# Save transcript
await api_client.save_transcript(session_id, transcript)

# Update status
await api_client.update_session_status(session_id, 'abandoned')
```

---

## Monitoring

### Key Metrics

- Agent API request count
- Agent API response time
- Authentication failures
- Session not found errors
- Transcript save success rate

### Logging

All agent API calls are logged with:
- Timestamp
- Method and path
- Session ID
- IP address
- Response status
- Duration

Example log:
```json
{
  "timestamp": "2024-01-15T10:30:00Z",
  "type": "agent_api_access",
  "method": "GET",
  "path": "/api/agent/sessions/uuid",
  "sessionId": "uuid",
  "ip": "10.0.0.1",
  "statusCode": 200,
  "duration": "45ms"
}
```

---

## Support

For issues or questions:
1. Check logs for errors
2. Verify `INTERNAL_API_KEY` matches
3. Ensure database migration ran successfully
4. Test endpoints with curl
5. Open GitHub issue

---

## Changelog

### 2024-12-14
- Initial implementation of agent API routes
- Added authentication middleware
- Created database migration
- Updated Python agent to use new routes
