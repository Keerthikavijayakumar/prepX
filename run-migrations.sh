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

# Try two different approaches for migrations

# First try: Use Supabase CLI with project ID
echo "Approach 1: Using Supabase CLI with project ID..."
npx supabase db push --db-url "$DATABASE_URL" || {
    # If that fails, try direct SQL approach
    echo ""
    echo "Supabase CLI approach failed, trying direct SQL approach..."
    echo ""
    
    # Extract SQL files and sort them
    MIGRATION_DIR="./supabase/migrations"
    
    if [ ! -d "$MIGRATION_DIR" ]; then
        echo "❌ Migration directory not found: $MIGRATION_DIR"
        exit 1
    fi
    
    echo "📂 Found migration directory: $MIGRATION_DIR"
    
    # Create migrations table if it doesn't exist
    echo "🔄 Creating migrations tracking table if it doesn't exist..."
    psql "$DATABASE_URL" -c "
        CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
            version text NOT NULL,
            statements text[],
            name text,
            PRIMARY KEY (version)
        );
    " || {
        echo "❌ Failed to create migrations table. Creating schema first..."
        psql "$DATABASE_URL" -c "CREATE SCHEMA IF NOT EXISTS supabase_migrations;" && \
        psql "$DATABASE_URL" -c "
            CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
                version text NOT NULL,
                statements text[],
                name text,
                PRIMARY KEY (version)
            );
        "
    }
    
    # Get list of already applied migrations
    echo "📋 Checking for already applied migrations..."
    APPLIED_MIGRATIONS=$(psql "$DATABASE_URL" -t -c "SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;")
    
    # Process each migration file
    for MIGRATION_FILE in $(find "$MIGRATION_DIR" -name "*.sql" | sort); do
        FILENAME=$(basename "$MIGRATION_FILE")
        VERSION=${FILENAME%%_*}
        
        # Check if migration has already been applied
        if echo "$APPLIED_MIGRATIONS" | grep -q "$VERSION"; then
            echo "✅ Migration already applied: $FILENAME"
            continue
        fi
        
        echo "🔄 Applying migration: $FILENAME"
        
        # Apply the migration
        if psql "$DATABASE_URL" -f "$MIGRATION_FILE"; then
            # Record the migration
            NAME=${FILENAME#*_}
            NAME=${NAME%.sql}
            echo "📝 Recording migration in tracking table: $VERSION - $NAME"
            
            psql "$DATABASE_URL" -c "INSERT INTO supabase_migrations.schema_migrations (version, statements, name) VALUES ('$VERSION', '{"applied"}', '$NAME');"
            
            echo "✅ Successfully applied migration: $FILENAME"
        else
            echo "❌ Failed to apply migration: $FILENAME"
            exit 1
        fi
    done
}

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
