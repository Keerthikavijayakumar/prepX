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

This application is configured for deployment on Vercel using the official Supabase CLI for database migrations.

### Prerequisites

1. A Vercel account
2. Supabase project with the following environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL` (PostgreSQL connection string)
   - `LIVEKIT_API_KEY`
   - `LIVEKIT_API_SECRET`
   - `LIVEKIT_URL`
   - `AI_GATEWAY_API_KEY` (Vercel AI Gateway API key)
   - `AGENT_NAME`
   - `FRONTEND_URL`

### Getting DATABASE_URL

Get your PostgreSQL connection string from Supabase:

1. Go to Supabase Dashboard → Project Settings → Database
2. Copy the "Connection String" (URI format, Transaction mode)
3. Replace `[YOUR-PASSWORD]` with your actual database password
4. Format: `postgresql://postgres:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres`

### Deployment Steps

1. **Connect your repository to Vercel:**

   - Go to [Vercel Dashboard](https://vercel.com/dashboard)
   - Click "Add New Project"
   - Import your Git repository

2. **Configure Environment Variables:**

   - In your Vercel project settings, go to "Environment Variables"
   - Add all the required environment variables listed above
   - **Important:** Make sure to add `DATABASE_URL` for migrations to work

3. **Deploy:**
   - Vercel will automatically deploy your application
   - The build process will:
     - Compile TypeScript to JavaScript
     - Run database migrations using Supabase CLI (`npx supabase db push`)
     - Deploy the Express app as a serverless function

### Environment-Specific Deployments

- **Development:** Uses `.env.development` locally
- **QA:** Uses `.env.qa` - deploy to a separate Vercel project
- **Production:** Uses environment variables set in Vercel dashboard

### Database Migrations

Database migrations are managed using the **Supabase CLI** (official recommended approach).

**Creating a new migration:**

```bash
npx supabase migration new <migration_name>
```

**Testing migrations locally:**

```bash
npx supabase db reset
```

**Migrations run automatically on Vercel deployment** via the `vercel-build` script.

See [MIGRATIONS.md](./MIGRATIONS.md) for detailed migration documentation.

### Dependencies

- **express** - Web framework
- **dotenv** - Environment variables
- **typescript** - Type safety
- **nodemon** - Development hot reload
- **@supabase/supabase-js** - Supabase client
- **livekit-server-sdk** - LiveKit integration
