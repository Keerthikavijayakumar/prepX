// run-migrations-node.js
// A Node.js script to run migrations directly using pg client

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Check if DATABASE_URL is set
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('\n❌ ERROR: DATABASE_URL environment variable is not set!');
  console.error('\n📋 To fix this:');
  console.error('1. Go to Vercel Dashboard → Your Project → Settings → Environment Variables');
  console.error('2. Add DATABASE_URL with your Supabase PostgreSQL connection string');
  console.error('\n📖 Format:');
  console.error('   postgresql://postgres:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres');
  console.error('\n📚 See VERCEL_SETUP.md for detailed instructions\n');
  process.exit(1);
}

console.log('✅ DATABASE_URL is set');
console.log('🔄 Running database migrations...\n');

// Log the database URL format (without exposing credentials)
const sanitizedUrl = databaseUrl.replace(/:[^:@]+@/, ':****@');
console.log(`🔍 Using database URL format: ${sanitizedUrl}`);

// Check if the URL looks like a Supabase URL
if (!databaseUrl.includes('supabase.co') && !databaseUrl.includes('pooler.supabase.com')) {
  console.warn('⚠️ Warning: The DATABASE_URL doesn\'t appear to be a Supabase URL');
  console.warn('   Expected format: postgresql://postgres:[PASSWORD]@db.[PROJECT-ID].supabase.co:5432/postgres');
}

// Parse the URL to get components
try {
  const dbUrl = new URL(databaseUrl);
  console.log(`🔍 Host: ${dbUrl.hostname}`);
  console.log(`🔍 Port: ${dbUrl.port || '5432'}`);
  console.log(`🔍 Database: ${dbUrl.pathname.substring(1)}`);
} catch (err) {
  console.warn(`⚠️ Warning: Unable to parse DATABASE_URL: ${err.message}`);
}

// Create a new PostgreSQL client with more options
const client = new pg.Client({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false }, // Required for Supabase
  connectionTimeoutMillis: 10000, // 10 seconds
  query_timeout: 30000 // 30 seconds
});

async function runMigrations() {
  try {
    // Connect to the database
    console.log('🔌 Connecting to database...');
    try {
      await client.connect();
      console.log('✅ Connected to database');
    } catch (err) {
      console.error('❌ Database connection failed:', err.message);
      console.error('\n📋 Troubleshooting tips:');
      console.error('1. Check that DATABASE_URL is correct');
      console.error('2. Ensure your database password is correct');
      console.error('3. Verify that the Supabase project ID is correct');
      console.error('4. Check if your IP is allowed in Supabase dashboard');
      console.error('5. Try using the direct connection string instead of pooler');
      console.error('\n📖 Example connection string:');
      console.error('   postgresql://postgres:password@db.ebrtnqezvsuovktkfgzk.supabase.co:5432/postgres');
      throw new Error(`Database connection failed: ${err.message}`);
    }

    // Create migrations schema and table if they don't exist
    console.log('🔄 Creating migrations tracking table if it doesn\'t exist...');
    
    try {
      await client.query(`
        CREATE SCHEMA IF NOT EXISTS supabase_migrations;
        
        CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
          version text NOT NULL,
          statements text[],
          name text,
          PRIMARY KEY (version)
        );
      `);
      console.log('✅ Migration tracking table ready');
    } catch (err) {
      console.error('❌ Error creating migrations table:', err.message);
      throw err;
    }

    // Get list of already applied migrations
    console.log('📋 Checking for already applied migrations...');
    const { rows: appliedMigrations } = await client.query(
      'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;'
    );
    
    const appliedVersions = new Set(appliedMigrations.map(row => row.version));
    console.log(`ℹ️ Found ${appliedVersions.size} previously applied migrations`);

    // Get migration files
    const migrationsDir = path.join(__dirname, 'supabase', 'migrations');
    
    if (!fs.existsSync(migrationsDir)) {
      console.error(`❌ Migration directory not found: ${migrationsDir}`);
      process.exit(1);
    }
    
    console.log(`📂 Found migration directory: ${migrationsDir}`);
    
    // Get all SQL files and sort them
    const migrationFiles = fs.readdirSync(migrationsDir)
      .filter(file => file.endsWith('.sql'))
      .sort();
      
    console.log(`📋 Found ${migrationFiles.length} migration files`);

    // Process each migration file
    for (const filename of migrationFiles) {
      const version = filename.split('_')[0];
      
      // Check if migration has already been applied
      if (appliedVersions.has(version)) {
        console.log(`✅ Migration already applied: ${filename}`);
        continue;
      }
      
      console.log(`🔄 Applying migration: ${filename}`);
      
      // Read the migration file
      const filePath = path.join(migrationsDir, filename);
      const sql = fs.readFileSync(filePath, 'utf8');
      
      try {
        // Start a transaction
        await client.query('BEGIN');
        
        // Apply the migration
        await client.query(sql);
        
        // Record the migration
        const name = filename.substring(version.length + 1).replace('.sql', '');
        await client.query(
          'INSERT INTO supabase_migrations.schema_migrations (version, statements, name) VALUES ($1, $2, $3)',
          [version, ['{applied}'], name]
        );
        
        // Commit the transaction
        await client.query('COMMIT');
        
        console.log(`✅ Successfully applied migration: ${filename}`);
      } catch (err) {
        // Rollback on error
        await client.query('ROLLBACK');
        console.error(`❌ Failed to apply migration ${filename}:`, err.message);
        throw err;
      }
    }

    console.log('\n✅ All migrations completed successfully!');
  } catch (err) {
    console.error('\n❌ Migration process failed:', err.message);
    process.exit(1);
  } finally {
    // Close the database connection
    await client.end();
  }
}

// Run migrations
runMigrations();
