// build-migrations.js
// This script runs Supabase migrations during Vercel deployment

import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Get the directory name using ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Supabase client with service role key
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Missing Supabase credentials. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

// Path to migration files
const migrationsDir = path.join(__dirname, 'supabase', 'migrations');

// Function to run migrations
async function runMigrations() {
  console.log('🔄 Starting database migrations...');
  
  try {
    // Check if migrations directory exists
    if (!fs.existsSync(migrationsDir)) {
      console.error(`❌ Migrations directory not found: ${migrationsDir}`);
      process.exit(1);
    }
    
    // Get all SQL files and sort them alphabetically
    const migrationFiles = fs.readdirSync(migrationsDir)
      .filter(file => file.endsWith('.sql'))
      .sort();
      
    if (migrationFiles.length === 0) {
      console.log('ℹ️ No migration files found.');
      return;
    }
    
    console.log(`📋 Found ${migrationFiles.length} migration files.`);
    
    // Create migrations table if it doesn't exist
    await supabase.rpc('create_migrations_table_if_not_exists').catch(async () => {
      // If RPC doesn't exist, create the table directly
      await supabase.from('_migrations').select('*').limit(1).catch(async () => {
        console.log('📦 Creating migrations tracking table...');
        await supabase.query(`
          CREATE TABLE IF NOT EXISTS _migrations (
            id SERIAL PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
            executed_at TIMESTAMPTZ DEFAULT NOW()
          );
        `);
      });
    });
    
    // Get already executed migrations
    const { data: executedMigrations, error } = await supabase
      .from('_migrations')
      .select('name');
      
    if (error) {
      console.error('❌ Failed to fetch executed migrations:', error);
      process.exit(1);
    }
    
    const executedMigrationNames = executedMigrations?.map(m => m.name) || [];
    
    // Run each migration that hasn't been executed yet
    for (const file of migrationFiles) {
      if (executedMigrationNames.includes(file)) {
        console.log(`✅ Migration already executed: ${file}`);
        continue;
      }
      
      console.log(`🔄 Executing migration: ${file}`);
      
      try {
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        const { error } = await supabase.query(sql);
        
        if (error) {
          console.error(`❌ Failed to execute migration ${file}:`, error);
          process.exit(1);
        }
        
        // Record the migration as executed
        const { error: insertError } = await supabase
          .from('_migrations')
          .insert({ name: file });
          
        if (insertError) {
          console.error(`❌ Failed to record migration ${file}:`, insertError);
          process.exit(1);
        }
        
        console.log(`✅ Successfully executed migration: ${file}`);
      } catch (err) {
        console.error(`❌ Error processing migration ${file}:`, err);
        process.exit(1);
      }
    }
    
    console.log('✅ All migrations completed successfully!');
  } catch (err) {
    console.error('❌ Migration process failed:', err);
    process.exit(1);
  }
}

// Run migrations
runMigrations();
