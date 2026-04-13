import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({
  // This is the specific IPv4-compatible link for your project
  connectionString: "postgresql://postgres.ecihxzcpsddeuctkatrg:rashuqueen123@aws-1-ap-northeast-1.pooler.supabase.com:6543/postgres",
  ssl: {
    rejectUnauthorized: false
  }
});

export const query = (text: string, params?: any[]) => pool.query(text, params);