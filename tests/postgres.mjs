import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'

export async function createDatabase(connectionString) {
  let db
  if (connectionString) {
    const pool = new pg.Pool({ connectionString })
    db = {
      query: (sql, args) => pool.query(sql, args),
      exec: sql => pool.query(sql),
      close: () => pool.end(),
      async transaction(callback) {
        const connection = await pool.connect()
        try {
          await connection.query('begin')
          const result = await callback({ query: (sql, args) => connection.query(sql, args), exec: sql => connection.query(sql) })
          await connection.query('commit')
          return result
        } catch (error) {
          await connection.query('rollback')
          throw error
        } finally {
          connection.release()
        }
      },
    }
  } else db = new PGlite()

  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      create publication supabase_realtime;
    `)
    const migrations = new URL('../supabase/migrations/', import.meta.url)
    for (const migration of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(await readFile(new URL(migration, migrations), 'utf8'))
    }
  } catch (error) {
    await db.close()
    throw error
  }
  return db
}

export async function asUser(db, user, query, params = []) {
  return db.transaction(async tx => {
    await tx.exec('set local role authenticated')
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user])
    return (await tx.query(query, params)).rows
  })
}
