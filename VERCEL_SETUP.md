# Vercel Deployment Setup Guide

## ✅ What Changed

We've migrated from a custom migration script to the **official Supabase CLI** for database migrations. This is the recommended approach by Supabase for production deployments.

## 🔑 Required Environment Variables in Vercel

You **MUST** add the following environment variable to your Vercel project for migrations to work:

### DATABASE_URL (Critical!)

This is the PostgreSQL connection string for your Supabase database.

**How to get it:**

1. Go to your Supabase Dashboard
2. Navigate to: **Project Settings** → **Database** → **Connection String**
3. Select **URI** format
4. Choose **Transaction** mode (not Session or Direct)
5. Copy the connection string
6. Replace `[YOUR-PASSWORD]` with your actual database password

**Format:**

```
postgresql://postgres:[YOUR-PASSWORD]@db.[YOUR-PROJECT-REF].supabase.co:5432/postgres
```

**Example:**

```
postgresql://postgres:MySecurePassword123@db.ebrtnqezvsuo.supabase.co:5432/postgres
```

### Other Required Environment Variables

Make sure these are also set in Vercel:

```
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
LIVEKIT_API_KEY=your-livekit-key
LIVEKIT_API_SECRET=your-livekit-secret
LIVEKIT_URL=wss://your-livekit-url
AI_GATEWAY_API_KEY=your-vercel-ai-gateway-key
AGENT_NAME=your-agent-name
FRONTEND_URL=https://your-frontend.vercel.app
NODE_ENV=production
```

## 📝 How to Add Environment Variables in Vercel

1. Go to your Vercel project dashboard
2. Click on **Settings**
3. Navigate to **Environment Variables**
4. For each variable:
   - Enter the **Key** (e.g., `DATABASE_URL`)
   - Enter the **Value** (e.g., your connection string)
   - Select which environments to apply it to (Production, Preview, Development)
   - Click **Save**

## 🚀 How Migrations Work Now

### CI / GitHub Actions

When you push to your repository:

1. **GitHub Actions** runs the `Supabase Migrations` workflow on the `qa` and `master` branches:
   - Uses the official Supabase CLI
   - Reads migration files from `supabase/migrations/`
   - Applies only new migrations that haven't been run yet
   - Tracks migrations in Supabase's internal `supabase_migrations.schema_migrations` table
2. **Vercel** builds TypeScript (`tsc`) and deploys your Express app without running migrations during the build.

### Migration Files Location

All migration files are in: `supabase/migrations/`

Files are named with timestamps: `YYYYMMDDHHMMSS_description.sql`

## 🔍 Verifying Migrations

After deployment, check your Supabase database:

1. Go to Supabase Dashboard → **SQL Editor**
2. Run this query to see applied migrations:

   ```sql
   SELECT * FROM supabase_migrations.schema_migrations
   ORDER BY version DESC;
   ```

3. Check if your tables exist:
   ```sql
   SELECT table_name
   FROM information_schema.tables
   WHERE table_schema = 'public';
   ```

## 🛠️ Creating New Migrations

### Locally

1. **Create a new migration file:**

   ```bash
   npx supabase migration new add_new_feature
   ```

2. **Edit the generated file** in `supabase/migrations/`

   ```sql
   -- Example: supabase/migrations/20241223100000_add_new_feature.sql
   CREATE TABLE IF NOT EXISTS public.new_table (
     id SERIAL PRIMARY KEY,
     name TEXT NOT NULL,
     created_at TIMESTAMPTZ DEFAULT NOW()
   );
   ```

3. **Test locally** (if you have Supabase running locally):

   ```bash
   npx supabase db reset
   ```

4. **Commit and push:**

   ```bash
   git add supabase/migrations/
   git commit -m "Add new migration"
   git push
   ```

5. **The Supabase Migrations GitHub Action will run the migration** on pushes to `qa` and `master`

## 🐛 Troubleshooting

### Migration fails with "DATABASE_URL not set"

- **Solution:** Add `DATABASE_URL` environment variable in Vercel settings

### Migration fails with "password authentication failed"

- **Solution:** Check that you replaced `[YOUR-PASSWORD]` in the connection string with your actual password

### Migration fails with "connection refused"

- **Solution:** Verify the connection string format and project reference ID

### Tables not appearing in database

- **Solution:**
  1. Check Vercel build logs for migration errors
  2. Verify migrations ran successfully
  3. Check the SQL syntax in your migration files

### How to check Vercel build logs

1. Go to Vercel Dashboard → Your Project
2. Click on the latest deployment
3. Click on **Building** to see build logs
4. Look for the migration output

## 📚 Additional Resources

- [Supabase CLI Documentation](https://supabase.com/docs/guides/cli)
- [Database Migrations Guide](https://supabase.com/docs/guides/deployment/database-migrations)
- [Managing Environments](https://supabase.com/docs/guides/deployment/managing-environments)
- [MIGRATIONS.md](./MIGRATIONS.md) - Detailed migration documentation

## ✨ Benefits of This Approach

1. **Official Support:** Uses Supabase's recommended method
2. **Better Tracking:** Migrations tracked in Supabase's internal table
3. **Idempotent:** Safe to run multiple times
4. **Rollback Support:** Can create reverse migrations
5. **CI/CD Ready:** Works seamlessly with Vercel and other platforms
6. **No Custom Code:** Relies on battle-tested Supabase CLI
