#!/bin/bash

# Setup script for Supabase CLI and migration
set -e

echo "🚀 Setting up Supabase CLI and running migration..."
echo ""

# Check if Supabase CLI is installed
if ! command -v supabase &> /dev/null; then
    echo "📦 Supabase CLI not found. Installing..."
    
    # Check if Homebrew is available (macOS)
    if command -v brew &> /dev/null; then
        echo "Installing via Homebrew..."
        brew install supabase/tap/supabase
    # Check if npm is available
    elif command -v npm &> /dev/null; then
        echo "Installing via npm..."
        npm install -g supabase
    else
        echo "❌ Neither Homebrew nor npm found. Please install one of them first."
        echo "   Homebrew: https://brew.sh"
        echo "   Node.js (includes npm): https://nodejs.org"
        exit 1
    fi
    
    echo "✅ Supabase CLI installed successfully"
else
    echo "✅ Supabase CLI already installed"
fi

echo ""
echo "📋 Next steps:"
echo ""
echo "Option A: Supabase CLI (Recommended for CI/CD)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "1. Login to Supabase:"
echo "   supabase login"
echo ""
echo "2. Link your project (get PROJECT_REF from dashboard):"
echo "   supabase link --project-ref YOUR_PROJECT_REF"
echo ""
echo "3. Push all migrations:"
echo "   supabase db push"
echo ""
echo "Option B: Supabase Dashboard (Easiest - 2 minutes)"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "1. Go to https://supabase.com/dashboard"
echo "2. Open SQL Editor → New Query"
echo "3. Run migrations in order:"
echo "   - Copy supabase/migrations/20241214000001_initial_schema.sql → Run"
echo "   - Copy supabase/migrations/20241214000002_add_agent_fields.sql → Run"
echo ""
echo "📚 Documentation:"
echo "   - supabase/README.md - Complete migration guide"
echo "   - MIGRATION_GUIDE.md - Quick reference"
echo "   - AGENT_API_DOCS.md - Agent API documentation"
