// Local PostgreSQL 17 for development, without Docker.
//
//   npm run db:start    start (initialises ./.pgdata on first run)
//   npm run db:stop     stop
//   npm run db:status   is it running?
//
// It runs as a background daemon (pg_ctl), so it keeps running after the
// command returns. Matches DATABASE_URL in .env.example:
//   postgresql://motivaid:motivaid@localhost:54329/motivaid
//
// Port 54329 is used instead of 5432 so it never collides with another
// Postgres already installed on the machine.
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const command = process.argv[2] ?? 'start';
const port = Number(process.env.PGPORT ?? 54329);
const root = join(import.meta.dirname, '..');
const dataDir = join(root, '.pgdata');
const user = 'motivaid';
const password = 'motivaid';
const database = 'motivaid';

// The platform package exports the paths of its binaries.
const { pg_ctl: pgCtl } = await import(`@embedded-postgres/${process.platform}-${process.arch}`);

const run = (args, opts = {}) => execFileSync(pgCtl, ['-D', dataDir, ...args], { stdio: 'inherit', ...opts });
const isRunning = () => {
  try {
    execFileSync(pgCtl, ['-D', dataDir, 'status'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

async function ensureDatabase() {
  const client = new pg.Client({ host: 'localhost', port, user, password, database: 'postgres' });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
    if (!rowCount) {
      await client.query(`CREATE DATABASE "${database}"`);
      console.log(`Created database "${database}".`);
    }
  } finally {
    await client.end();
  }
}

if (command === 'start') {
  if (!existsSync(join(dataDir, 'PG_VERSION'))) {
    console.log('Initialising a new cluster in .pgdata ...');
    // Only initialise through the library (it sets the password); pg_ctl runs the server.
    await new EmbeddedPostgres({ databaseDir: dataDir, user, password, port, persistent: true, onLog: () => {} }).initialise();
  }
  if (isRunning()) {
    console.log('PostgreSQL is already running.');
  } else {
    run(['-o', `-p ${port}`, '-l', join(dataDir, 'server.log'), '-w', 'start'], { stdio: 'ignore' });
  }
  await ensureDatabase();
  console.log(`PostgreSQL running on localhost:${port} (database "${database}"). Stop with: npm run db:stop`);
} else if (command === 'stop') {
  if (isRunning()) run(['-m', 'fast', 'stop']);
  else console.log('PostgreSQL is not running.');
} else if (command === 'status') {
  console.log(isRunning() ? `PostgreSQL is running on localhost:${port}.` : 'PostgreSQL is not running.');
} else {
  console.error(`Unknown command "${command}". Use start, stop or status.`);
  process.exit(1);
}
