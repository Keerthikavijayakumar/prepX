#!/bin/bash

# Migration script for Vercel deployment
# This script validates DATABASE_URL and runs Supabase migrations

echo "🔍 Checking DATABASE_URL environment variable..."

if [ -z "$DATABASE_URL" ]; then
    echo ""
    echo "❌ ERROR: DATABASE_URL environment variable is not set!"
    echo ""
    echo "📋 To fix this:"
    echo "1. Go to Vercel Dashboard → Your Project → Settings → Environment Variables"
    echo "2. Add DATABASE_URL with your Supabase PostgreSQL connection string"
    echo ""
    echo "📖 Format:"
    echo "   postgresql://postgres:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres"
    echo ""
    echo "📚 See VERCEL_SETUP.md for detailed instructions"
    echo ""
    exit 1
fi

echo "✅ DATABASE_URL is set"
echo "🔄 Running database migrations..."
echo ""

# Run migrations using Supabase CLI
npx supabase db push --db-url "$DATABASE_URL"

MIGRATION_EXIT_CODE=$?

if [ $MIGRATION_EXIT_CODE -eq 0 ]; then
    echo ""
    echo "✅ Migrations completed successfully!"
    exit 0
else
    echo ""
    echo "❌ Migration failed with exit code $MIGRATION_EXIT_CODE"
    echo "📚 Check the error messages above for details"
    exit $MIGRATION_EXIT_CODE
fi
