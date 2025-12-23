# 🔑 DATABASE_URL Setup Guide

## ❌ Current Error

You're seeing a connection error with your database:

```
connect ENETUNREACH 2406:da1a:6b0:f61c:6fc8:5675:b6f9:7beb:5432 - Local (:::0)
Error: Command "npm run vercel-build" exited with 1
```

This is happening because the connection string is using an IPv6 address instead of a hostname.

## ✅ Solution: Add DATABASE_URL to Vercel

### Step 1: Get Your Database Connection String

1. **Go to Supabase Dashboard**

   - Visit: https://supabase.com/dashboard
   - Select your project (ebrtnqezvsuovktkfgzk)

2. **Navigate to Database Settings**

   - Click on **Settings** (gear icon in sidebar)
   - Click on **Database**

3. **Find Connection String**

   - Scroll down to **Connection string** section
   - Select **URI** tab (not Prisma, not JDBC)
   - **IMPORTANT: Use the DIRECT CONNECTION, not the pooler**
   - Your connection string should look like this:
     ```
     postgresql://postgres:[YOUR-PASSWORD]@db.ebrtnqezvsuovktkfgzk.supabase.co:5432/postgres
     ```
   - **DO NOT USE** the pooler connection string that looks like:
     ```
     postgresql://postgres.[PROJECT-REF]:[YOUR-PASSWORD]@aws-0-us-west-1.pooler.supabase.com:6543/postgres
     ```
   - The pooler connection is causing the IPv6 error

4. **Replace the Password**
   - Replace `[YOUR-PASSWORD]` with your actual database password
   - If you don't remember it, you can reset it in the Database settings
   - Click on **Database Password** in the sidebar
   - Click **Reset Database Password**
   - Copy the new password and use it in your connection string

### Step 2: Add to Vercel Environment Variables

1. **Go to Vercel Dashboard**

   - Visit: https://vercel.com/dashboard
   - Select your project

2. **Open Settings**

   - Click on **Settings** tab
   - Click on **Environment Variables** in the left sidebar

3. **Add DATABASE_URL**
   - Click **Add New** button
   - **Key:** `DATABASE_URL`
   - **Value:** Paste your connection string (with password replaced)
   - **Environments:** Select all (Production, Preview, Development)
   - Click **Save**

### Step 3: Redeploy

After adding the environment variable:

1. **Trigger a new deployment:**

   - Go to **Deployments** tab
   - Click the **...** menu on the latest deployment
   - Click **Redeploy**

   OR

   - Push a new commit to your repository
   - Vercel will automatically deploy

2. **Monitor the build logs:**
   - Click on the new deployment
   - Click **Building** to see logs
   - Look for migration output

## 📋 Example Connection Strings

### Direct Connection (USE THIS ONE)

```
postgresql://postgres:MySecurePassword123@db.ebrtnqezvsuovktkfgzk.supabase.co:5432/postgres
```

### Transaction Mode Pooler (DO NOT USE - Causes IPv6 errors)

```
postgresql://postgres.abcdefghijklmnop:MySecurePassword123@aws-0-us-west-1.pooler.supabase.com:6543/postgres
```

### What Each Part Means:

- `postgresql://` - Protocol
- `postgres` - Username (default for Supabase)
- `MySecurePassword123` - Your database password
- `db.ebrtnqezvsuovktkfgzk.supabase.co` - Your database host
- `5432` - PostgreSQL port
- `postgres` - Database name

## ⚠️ Important Notes

1. **Keep it Secret:** Never commit DATABASE_URL to your repository
2. **Use Transaction Mode:** For migrations, use the transaction pooler connection string
3. **Password Special Characters:** If your password has special characters, they may need to be URL-encoded
4. **Test Locally First:** You can test the connection string locally before adding to Vercel

## 🧪 Testing Your Connection String

We've included a test script to verify your connection string. Run it locally:

```bash
# Install pg package if needed
npm install pg

# Run the test script with your connection string
node test-db-connection.js "postgresql://postgres:YOUR_PASSWORD@db.ebrtnqezvsuovktkfgzk.supabase.co:5432/postgres"
```

This will verify that:

1. The connection works
2. The database is accessible
3. The migrations table exists (if migrations have been run)
4. List all tables in the public schema

## 🔍 Verifying It's Set Correctly

After adding DATABASE_URL to Vercel, you should see in your build logs:

```
✅ DATABASE_URL is set
🔄 Running database migrations...
```

Instead of:

```
❌ ERROR: DATABASE_URL environment variable is not set!
```

## 📚 Additional Resources

- [Supabase Database Settings](https://supabase.com/dashboard/project/_/settings/database)
- [Vercel Environment Variables](https://vercel.com/docs/concepts/projects/environment-variables)
- [VERCEL_SETUP.md](./VERCEL_SETUP.md) - Complete setup guide
- [MIGRATIONS.md](./MIGRATIONS.md) - Migration documentation

## 🆘 Still Having Issues?

If you're still seeing errors after adding DATABASE_URL:

1. **Check the connection string format** - Make sure there are no extra spaces
2. **Verify the password** - Try resetting your database password in Supabase
3. **Check the project reference** - Make sure the project ID in the URL is correct
4. **Try direct connection** - Use the direct connection string instead of pooler
5. **Check Vercel logs** - Look for more specific error messages in the build logs
