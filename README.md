# Panelroom Backend

A production-ready Express.js backend for the Panelroom application.

## 🚀 Structure

```
src/
├── app.ts              # Express app setup
├── server.ts           # Server entry point
├── middleware/         # Error & 404 handlers
│   ├── errorHandler.ts
│   └── notFoundHandler.ts
└── routes/             # API routes
    ├── index.ts        # Main router
    └── health.ts       # Health check endpoint
```

## Available Endpoints

- `GET /health` - Basic health check
- `GET /api/health` - Detailed health check with system info

## Local Development

```bash
npm install    # Install dependencies
npm run dev     # Start development server
npm run dev:qa  # Start development server with QA environment
npm run build   # Build for production
npm start       # Run production server
```

## 🌐 Deployment to Vercel

### Prerequisites

1. A Vercel account
2. The Vercel CLI installed: `npm i -g vercel`

### Deployment Steps

1. **Login to Vercel**

   ```bash
   vercel login
   ```

2. **Deploy to Vercel**

   ```bash
   vercel
   ```

   Follow the prompts to link to your Vercel project.

3. **Set Environment Variables**

   In the Vercel dashboard, go to your project settings and add the following environment variables:

   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `LIVEKIT_URL`
   - `LIVEKIT_API_KEY`
   - `LIVEKIT_API_SECRET`
   - `AGENT_SECRET_KEY`
   - `FRONTEND_URL` (set to your frontend URL)
   - `NODE_ENV` (set to `production`)

4. **Production Deployment**

   ```bash
   vercel --prod
   ```

### Dependencies

- **express** - Web framework
- **dotenv** - Environment variables
- **typescript** - Type safety
- **nodemon** - Development hot reload
- **@supabase/supabase-js** - Supabase client
- **livekit-server-sdk** - LiveKit integration
