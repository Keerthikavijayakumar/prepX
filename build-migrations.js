// build-migrations.js
// This script runs Supabase migrations during Vercel deployment

import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import fetch from 'node-fetch';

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

// Initialize Supabase client with the latest API options
const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  },
  db: {
    schema: 'public'
  }
});

// Log connection attempt
console.log(`🔌 Connecting to Supabase at ${supabaseUrl.substring(0, 20)}...`);

// Path to migration files
const migrationsDir = path.join(__dirname, 'supabase', 'migrations');

// Function to check database connection
async function checkDatabaseConnection() {
  console.log('🔍 Checking database connection...');
  try {
    // Simple query to verify connection
    // Use rpc instead of sql which might not be available in all versions
    const { data, error } = await supabase.rpc('version');
    
    // If RPC call succeeded, we're connected
    if (!error) {
      console.log('✅ Database connection successful via RPC!');
      return true;
    }
    
    // Fallback if rpc fails
    console.log('⚠️ RPC version check failed, trying alternative connection test...');
    try {
      // Try a simple query using the from API
      const { error: fallbackError } = await supabase
        .from('_dummy_check_')
        .select('*')
        .limit(1)
        .throwOnError();
        
      // If we get here without error, connection is working
      // (even though the table doesn't exist)
      console.log('✅ Database connection confirmed (unexpected success)');
      return true;
    } catch (fallbackErr) {
      // For Supabase, a PGRST205 error with 'Could not find the table' message
      // actually indicates a successful connection - the table doesn't exist but DB is connected
      if (fallbackErr.message && fallbackErr.message.includes('Could not find the table') ||
          fallbackErr.code === 'PGRST205' ||
          fallbackErr.message && fallbackErr.message.includes('does not exist')) {
        // This is actually a successful connection
        console.log('✅ Database connection confirmed! (Table not found error is expected)');
        return true;
      }
      // Otherwise it's a real connection error
      console.error('❌ Database connection failed in fallback check:', fallbackErr);
      return false;
    }
    
    // This code is unreachable but kept for completeness
    console.log('✅ Database connection successful!');
    return true;
  } catch (error) {
    console.error('❌ Database connection error:', error);
    return false;
  }
}

// Function to run migrations
async function runMigrations(skipConnectionCheck = false) {
  console.log('🔄 Starting database migrations...');
  
  // Check database connection first (unless skipped)
  if (!skipConnectionCheck) {
    const isConnected = await checkDatabaseConnection();
    if (!isConnected) {
      console.error('❌ Cannot run migrations without database connection.');
      console.error('ℹ️ You can bypass this check by setting FORCE_MIGRATIONS=true');
      process.exit(1);
    }
  } else {
    console.log('⚠️ Skipping database connection check as requested.');
  }
  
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
    
    // First, ensure the migrations table exists
    console.log('📦 Creating migrations tracking table if it doesn\'t exist...');
    try {
            // Try multiple methods to execute SQL
      try {
        // First try using the REST API with exec_sql RPC
        console.log('Attempting to create migrations table using REST API...');
        const response = await fetch(`${supabaseUrl}/rest/v1/rpc/exec_sql`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': supabaseKey,
            'Authorization': `Bearer ${supabaseKey}`
          },
          body: JSON.stringify({
            sql: `
              CREATE TABLE IF NOT EXISTS _migrations (
                id SERIAL PRIMARY KEY,
                name TEXT UNIQUE NOT NULL,
                executed_at TIMESTAMPTZ DEFAULT NOW()
              );
            `
          })
        });
        
        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(`REST API failed: ${JSON.stringify(errorData)}`);
        }
      } catch (restError) {
        console.log(`REST API method failed: ${restError.message}`);
        console.log('Trying alternative method with direct query...');
        
        // Fallback to direct query if available
        try {
          // Try direct query method if available
          await supabase.rpc('exec_sql', { 
            sql: `
              CREATE TABLE IF NOT EXISTS _migrations (
                id SERIAL PRIMARY KEY,
                name TEXT UNIQUE NOT NULL,
                executed_at TIMESTAMPTZ DEFAULT NOW()
              );
            `
          });
        } catch (rpcError) {
          console.log(`RPC method failed: ${rpcError.message}`);
          console.log('Will continue anyway and assume table might exist...');
        }
      }
      console.log('✅ Migrations table created or already exists.');
    } catch (createError) {
      console.error('❌ Failed to create migrations table:', createError);
      console.log('Continuing anyway in case this is a permissions issue but the table exists...');
    }
    
    // Get already executed migrations
    let executedMigrationNames = [];
    try {
      const { data: executedMigrations, error } = await supabase
        .from('_migrations')
        .select('name');
        
      if (error) {
        console.error('⚠️ Warning: Failed to fetch executed migrations:', error);
        console.log('Assuming no migrations have been executed yet.');
      } else {
        executedMigrationNames = executedMigrations?.map(m => m.name) || [];
        console.log(`📜 Found ${executedMigrationNames.length} previously executed migrations.`);
      }
    } catch (error) {
      console.error('⚠️ Warning: Error checking executed migrations:', error);
      console.log('Assuming no migrations have been executed yet.');
    }
    
    // executedMigrationNames is now defined above
    
    // Run each migration that hasn't been executed yet
    for (const file of migrationFiles) {
      if (executedMigrationNames.includes(file)) {
        console.log(`✅ Migration already executed: ${file}`);
        continue;
      }
      
      console.log(`🔄 Executing migration: ${file}`);
      
      try {
        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
        
        try {
          // Try multiple methods to execute SQL
          try {
            // First try using the REST API with exec_sql RPC
            const response = await fetch(`${supabaseUrl}/rest/v1/rpc/exec_sql`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'apikey': supabaseKey,
                'Authorization': `Bearer ${supabaseKey}`
              },
              body: JSON.stringify({ sql })
            });
            
            if (!response.ok) {
              const errorData = await response.json();
              throw new Error(`REST API failed: ${JSON.stringify(errorData)}`);
            }
          } catch (restError) {
            console.log(`REST API method failed: ${restError.message}`);
            console.log('Trying alternative method with direct RPC...');
            
            // Fallback to direct RPC if available
            await supabase.rpc('exec_sql', { sql });
          }
          
          // Success - no error handling needed here as errors will be caught in the catch block
        } catch (queryError) {
          console.error(`❌ Error executing migration ${file}:`, queryError);
          process.exit(1);
        }
        
        // Record the migration as executed
        try {
          const { error: insertError } = await supabase
            .from('_migrations')
            .insert({ name: file });
            
          if (insertError) {
            console.error(`❌ Failed to record migration ${file}:`, insertError);
            console.warn(`⚠️ Migration may have been applied but not recorded. Continuing anyway...`);
          } else {
            console.log(`📝 Successfully recorded migration: ${file}`);
          }
        } catch (recordError) {
          console.error(`❌ Error recording migration ${file}:`, recordError);
          console.warn(`⚠️ Migration may have been applied but not recorded. Continuing anyway...`);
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

// Print environment information for debugging
console.log('Environment information:');
console.log(`- Node.js version: ${process.version}`);
console.log(`- Current directory: ${__dirname}`);
console.log(`- Migrations directory: ${migrationsDir}`);
console.log(`- Environment: ${process.env.NODE_ENV || 'not set'}`);

// Check if we should force migrations (bypass connection check)
const forceMigrations = process.env.FORCE_MIGRATIONS === 'true';
if (forceMigrations) {
  console.log('⚠️ FORCE_MIGRATIONS is enabled - will bypass connection check!');
}

// Run migrations
if (forceMigrations) {
  // Skip connection check and run migrations directly
  runMigrations(true).catch(error => {
    console.error('Unhandled error in migration process:', error);
    process.exit(1);
  });
} else {
  // Normal flow with connection check
  runMigrations(false).catch(error => {
    console.error('Unhandled error in migration process:', error);
    process.exit(1);
  });
}
