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
    const { data, error } = await supabase.sql('SELECT 1 as connected');
      
    if (error) {
      console.error('❌ Database connection failed:', error);
      return false;
    }
    
    console.log('✅ Database connection successful!');
    return true;
  } catch (error) {
    console.error('❌ Database connection error:', error);
    return false;
  }
}

// Function to run migrations
async function runMigrations() {
  console.log('🔄 Starting database migrations...');
  
  // Check database connection first
  const isConnected = await checkDatabaseConnection();
  if (!isConnected) {
    console.error('❌ Cannot run migrations without database connection.');
    process.exit(1);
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
      // Create the migrations table directly with SQL
      await supabase.sql(`
        CREATE TABLE IF NOT EXISTS _migrations (
          id SERIAL PRIMARY KEY,
          name TEXT UNIQUE NOT NULL,
          executed_at TIMESTAMPTZ DEFAULT NOW()
        );
      `);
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
          // Execute the SQL migration using the correct API
          const result = await supabase.sql(sql);
          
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

// Run migrations
runMigrations().catch(error => {
  console.error('Unhandled error in migration process:', error);
  process.exit(1);
});
