# Database Migrations Guide

This project uses **Supabase CLI** for database migrations, following the official Supabase best practices.

## Prerequisites

- Supabase CLI installed (included as dev dependency)
- `DATABASE_URL` environment variable set in Vercel

## How Migrations Work

### Local Development

1. **Create a new migration:**

   ```bash
   npx supabase migration new <migration_name>
   ```

2. **Write your SQL in the generated file:**

   - File location: `supabase/migrations/<timestamp>_<migration_name>.sql`
   - Add your DDL statements (CREATE TABLE, ALTER TABLE, etc.)

3. **Apply migrations locally:**
   ```bash
   npx supabase db reset
   ```
   This recreates your local database and applies all migrations.

### Vercel Deployment

Migrations run automatically during the Vercel build process via the `vercel-build` script:

```bash
tsc && npx supabase db push --db-url $DATABASE_URL
```

**Important:** You must set the `DATABASE_URL` environment variable in your Vercel project settings.

## Setting up DATABASE_URL in Vercel

1. Go to your Vercel project settings
2. Navigate to Environment Variables
3. Add `DATABASE_URL` with the value from your Supabase project:
   ```
   postgresql://postgres:[YOUR-PASSWORD]@db.[YOUR-PROJECT-REF].supabase.co:5432/postgres
   ```

You can find this connection string in:

- Supabase Dashboard → Project Settings → Database → Connection String (URI)
- Make sure to use the **Transaction** mode connection string
- Replace `[YOUR-PASSWORD]` with your database password

## Migration Best Practices

1. **Always test migrations locally first**

   ```bash
   npx supabase db reset
   ```

2. **Keep migrations atomic** - One migration should do one thing

3. **Never modify existing migrations** - Create new ones instead

4. **Use descriptive names** for migrations

5. **Commit migrations to git** before deploying

## Troubleshooting

### Migration fails on Vercel

- Check that `DATABASE_URL` is set correctly in Vercel environment variables
- Ensure the database password is correct
- Verify the connection string format

### Local migrations not working

- Run `npx supabase start` to start local Supabase
- Check `supabase/config.toml` for correct configuration

### Need to rollback a migration

- Create a new migration that reverses the changes
- Never delete migration files from the migrations folder

## Example Migration

```sql
-- Create a new table
CREATE TABLE IF NOT EXISTS public.employees (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add RLS policies
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read access for all users" ON public.employees
  FOR SELECT USING (true);
```

## Additional Resources

- [Supabase CLI Documentation](https://supabase.com/docs/guides/cli)
- [Database Migrations Guide](https://supabase.com/docs/guides/deployment/database-migrations)
- [Managing Environments](https://supabase.com/docs/guides/deployment/managing-environments)
