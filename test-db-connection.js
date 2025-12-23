// test-db-connection.js
// A simple script to test database connection

import pg from 'pg';

// Get DATABASE_URL from environment or argument
const databaseUrl = process.env.DATABASE_URL || process.argv[2];

if (!databaseUrl) {
  console.error('\n❌ ERROR: No DATABASE_URL provided!');
  console.error('Please provide DATABASE_URL as an environment variable or command line argument:');
  console.error('\nUsage:');
  console.error('  node test-db-connection.js "postgresql://postgres:password@db.example.supabase.co:5432/postgres"');
  console.error('  # OR');
  console.error('  DATABASE_URL="postgresql://..." node test-db-connection.js');
  process.exit(1);
}

// Log the database URL format (without exposing credentials)
const sanitizedUrl = databaseUrl.replace(/:[^:@]+@/, ':****@');
console.log(`\n🔍 Testing connection to: ${sanitizedUrl}`);

// Parse the URL to get components
try {
  const dbUrl = new URL(databaseUrl);
  console.log(`🔍 Host: ${dbUrl.hostname}`);
  console.log(`🔍 Port: ${dbUrl.port || '5432'}`);
  console.log(`🔍 Database: ${dbUrl.pathname.substring(1)}`);
  console.log(`🔍 Username: ${dbUrl.username}`);
  console.log(`🔍 Password: ${'*'.repeat(8)}`);
} catch (err) {
  console.warn(`⚠️ Warning: Unable to parse DATABASE_URL: ${err.message}`);
}

// Create a new PostgreSQL client
const client = new pg.Client({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false }, // Required for Supabase
  connectionTimeoutMillis: 5000, // 5 seconds
});

async function testConnection() {
  console.log('\n🔌 Attempting to connect...');
  
  try {
    // Connect to the database
    await client.connect();
    console.log('✅ Connected successfully!');
    
    // Test a simple query
    console.log('\n🔍 Testing simple query...');
    const { rows } = await client.query('SELECT current_timestamp as time, current_database() as database');
    console.log(`✅ Query successful! Database: ${rows[0].database}, Time: ${rows[0].time}`);
    
    // Check if migrations table exists
    console.log('\n🔍 Checking for migrations table...');
    try {
      const { rowCount } = await client.query(`
        SELECT * FROM information_schema.tables 
        WHERE table_schema = 'supabase_migrations' 
        AND table_name = 'schema_migrations'
      `);
      
      if (rowCount > 0) {
        console.log('✅ Migrations table exists');
        
        // Check migrations
        const { rows: migrations } = await client.query(`
          SELECT count(*) as count FROM supabase_migrations.schema_migrations
        `);
        console.log(`✅ Found ${migrations[0].count} applied migrations`);
      } else {
        console.log('⚠️ Migrations table does not exist yet');
      }
    } catch (err) {
      console.log('⚠️ Could not check migrations table:', err.message);
    }
    
    // List tables in public schema
    console.log('\n🔍 Listing tables in public schema...');
    const { rows: tables } = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public'
      ORDER BY table_name
    `);
    
    if (tables.length === 0) {
      console.log('⚠️ No tables found in public schema');
    } else {
      console.log(`✅ Found ${tables.length} tables:`);
      tables.forEach(table => {
        console.log(`   - ${table.table_name}`);
      });
    }
    
    console.log('\n✅ All tests passed! Your DATABASE_URL is working correctly.');
  } catch (err) {
    console.error('\n❌ Connection failed:', err.message);
    console.error('\n📋 Troubleshooting tips:');
    console.error('1. Check that DATABASE_URL is correct');
    console.error('2. Ensure your database password is correct');
    console.error('3. Verify that the Supabase project ID is correct');
    console.error('4. Check if your IP is allowed in Supabase dashboard');
    console.error('5. Try using the direct connection string instead of pooler');
    
    if (err.message.includes('ENOTFOUND')) {
      console.error('\n⚠️ The hostname could not be found. Check your project ID in the URL.');
    } else if (err.message.includes('password authentication failed')) {
      console.error('\n⚠️ Password authentication failed. Double-check your password.');
    } else if (err.message.includes('ETIMEDOUT') || err.message.includes('ENETUNREACH')) {
      console.error('\n⚠️ Network timeout or unreachable. Try using a direct connection string:');
      console.error('   postgresql://postgres:password@db.ebrtnqezvsuovktkfgzk.supabase.co:5432/postgres');
    }
  } finally {
    // Close the connection
    await client.end();
  }
}

// Run the test
testConnection().catch(console.error);
