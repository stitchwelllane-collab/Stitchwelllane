/**
 * Permanent storage for Stitchwelllane.
 *
 * On Vercel the file system is wiped, so every product, order, coupon and payment is kept in a
 * Postgres database (Neon / Supabase / any Postgres) given by DATABASE_URL or POSTGRES_URL.
 * The website, the admin panel and the mobile app all read from this one database, so a change
 * saved in the admin panel shows up everywhere on the next request.
 *
 * Without a database URL (local development) the server keeps using .data/store.json.
 */
import postgres from 'postgres';

export type Row = Record<string, any>;
export interface QueryRunner {
  query(text: string, params?: any[]): Promise<Row[]>;
}

/** Collections stored one row per item. `key` is the field used as the row id. */
export const COLLECTIONS: Record<string, { key: string; order: 'index' | ((item: any) => number) }> = {
  products: { key: 'id', order: 'index' },
  coupons: { key: 'code', order: 'index' },
  orders: { key: 'id', order: (o) => -(Date.parse(o?.createdAt || '') || 0) },
  payments: { key: 'id', order: (p) => -(Date.parse(p?.transactionDate || '') || 0) },
  contacts: { key: 'id', order: (c) => -(Date.parse(c?.createdAt || c?.date || '') || 0) },
  paymentSessions: { key: 'id', order: (s) => -(Number(s?.createdAt) || 0) },
  suppliers: { key: 'id', order: 'index' },
  purchaseBatches: { key: 'id', order: (b) => -(Date.parse(b?.purchaseDate || b?.createdAt || '') || 0) },
  stockMovements: { key: 'id', order: (m) => -(Date.parse(m?.createdAt || '') || 0) },
  batchCostEdits: { key: 'id', order: (e) => -(Date.parse(e?.editedAt || '') || 0) },
  orderTaxRetention: { key: 'orderId', order: (r) => -(Date.parse(r?.permanentlyDeletedAt || r?.orderDate || '') || 0) },
  saleAds: { key: 'id', order: 'index' },
};

/** Single values stored as one row each under collection "meta". */
export const META_KEYS = ['razorpayConfig', 'newsletterSubscribers', 'processedWebhookEvents', 'siteSettings', 'businessSettings', 'profitSettings', 'recategoriseLog', 'saleAdsSeeded'];

const DB_URL = (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();

let runner: QueryRunner | null = null;
if (DB_URL) {
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(DB_URL);
  const client = postgres(DB_URL, {
    max: 3,
    prepare: false, // works with Neon / Supabase connection poolers
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: isLocal ? false : 'require',
  });
  runner = { query: (text, params = []) => client.unsafe(text, params) as unknown as Promise<Row[]> };
}

/** Used by tests to plug in an in-memory database. */
export function setQueryRunner(r: QueryRunner | null) {
  runner = r;
  schemaReady = null;
}

export function dbEnabled(): boolean {
  return runner !== null;
}

let schemaReady: Promise<void> | null = null;
function ensureSchema(): Promise<void> {
  if (!runner) return Promise.resolve();
  if (!schemaReady) {
    const r = runner;
    schemaReady = (async () => {
      await r.query(`create table if not exists swl_docs (
        collection text not null,
        id text not null,
        pos double precision not null default 0,
        data jsonb not null,
        updated_at timestamptz not null default now(),
        primary key (collection, id)
      )`);
      await r.query(`create table if not exists swl_images (
        id text primary key,
        mime text not null,
        data bytea not null,
        created_at timestamptz not null default now()
      )`);
    })().catch((e) => {
      schemaReady = null;
      throw e;
    });
  }
  return schemaReady;
}

/** What was last read from / written to the database, row key -> JSON. */
let snapshot = new Map<string, string>();
let writeChain: Promise<void> = Promise.resolve();

function rowsOf(store: Row): Map<string, { c: string; i: string; p: number; d: any; json: string }> {
  const out = new Map<string, { c: string; i: string; p: number; d: any; json: string }>();
  for (const [coll, cfg] of Object.entries(COLLECTIONS)) {
    const list: any[] = Array.isArray(store[coll]) ? store[coll] : [];
    list.forEach((item, index) => {
      if (!item) return;
      const id = String(item[cfg.key] ?? '').trim();
      if (!id) return;
      const pos = cfg.order === 'index' ? index : cfg.order(item);
      const json = JSON.stringify(item);
      out.set(`${coll}|${id}`, { c: coll, i: id, p: pos, d: item, json: `${pos}|${json}` });
    });
  }
  for (const key of META_KEYS) {
    if (store[key] === undefined) continue;
    const json = JSON.stringify(store[key]);
    out.set(`meta|${key}`, { c: 'meta', i: key, p: 0, d: store[key], json: `0|${json}` });
  }
  return out;
}

/** Reads the whole store. Returns null when the database is still empty. */
export async function loadFromDb(): Promise<Row | null> {
  if (!runner) return null;
  await ensureSchema();
  const rows = await runner.query('select collection, id, pos, data from swl_docs order by collection, pos, id');
  if (!rows.length) return null;
  const store: Row = {};
  for (const c of Object.keys(COLLECTIONS)) store[c] = [];
  for (const r of rows) {
    const data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
    if (r.collection === 'meta') store[r.id] = data;
    else if (store[r.collection]) store[r.collection].push(data);
  }
  snapshot = new Map();
  for (const [k, v] of rowsOf(store)) snapshot.set(k, v.json);
  return store;
}

/**
 * Writes only what changed since the last load/save. Safe to call often;
 * returns a promise that resolves when the write is committed.
 */
export function saveToDb(store: Row): Promise<void> {
  if (!runner) return Promise.resolve();
  const current = rowsOf(store);
  const upserts: { c: string; i: string; p: number; d: any }[] = [];
  const deletes: string[] = [];
  for (const [k, v] of current) {
    if (snapshot.get(k) !== v.json) upserts.push({ c: v.c, i: v.i, p: v.p, d: v.d });
  }
  for (const k of snapshot.keys()) {
    if (!current.has(k)) deletes.push(k);
  }
  if (!upserts.length && !deletes.length) return writeChain;

  // Optimistically record the new state; roll back on failure so the next save retries.
  const before = new Map(snapshot);
  for (const [k, v] of current) snapshot.set(k, v.json);
  for (const k of deletes) snapshot.delete(k);

  const r = runner;
  const job = async () => {
    await ensureSchema();
    for (let i = 0; i < upserts.length; i += 200) {
      const chunk = upserts.slice(i, i + 200);
      await r.query(
        `insert into swl_docs (collection, id, pos, data)
         select x->>'c', x->>'i', (x->>'p')::double precision, x->'d'
         from jsonb_array_elements(($1::text)::jsonb) as x
         on conflict (collection, id) do update
           set pos = excluded.pos, data = excluded.data, updated_at = now()`,
        [JSON.stringify(chunk)]
      );
    }
    if (deletes.length) {
      await r.query(`delete from swl_docs where (collection || '|' || id) = any($1::text[])`, [deletes]);
    }
  };
  writeChain = writeChain.then(job).catch((err) => {
    console.error('[db] save failed, will retry on next change:', err?.message || err);
    for (const [k] of current) {
      if (before.has(k)) snapshot.set(k, before.get(k)!);
      else snapshot.delete(k);
    }
    for (const k of deletes) if (before.has(k)) snapshot.set(k, before.get(k)!);
    throw err;
  });
  const result = writeChain;
  writeChain = writeChain.catch(() => undefined);
  return result;
}

/** Resolves once every queued write has finished (errors are swallowed here). */
export function flushWrites(): Promise<void> {
  return writeChain.catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Product photos uploaded from the admin panel
// ---------------------------------------------------------------------------
export async function saveImage(id: string, mime: string, data: Buffer): Promise<void> {
  if (!runner) throw new Error('Database not configured');
  await ensureSchema();
  await runner.query(
    `insert into swl_images (id, mime, data) values ($1, $2, decode($3, 'base64'))
     on conflict (id) do nothing`,
    [id, mime, data.toString('base64')]
  );
}

export async function readImage(id: string): Promise<{ mime: string; data: Buffer } | null> {
  if (!runner) return null;
  await ensureSchema();
  const rows = await runner.query(`select mime, encode(data, 'base64') as b64 from swl_images where id = $1`, [id]);
  if (!rows.length) return null;
  return { mime: rows[0].mime, data: Buffer.from(rows[0].b64, 'base64') };
}

// ---------------------------------------------------------------------------
// One-at-a-time request lock (per server instance) so a request never works on
// a store that another request has just reloaded underneath it.
// ---------------------------------------------------------------------------
let lockTail: Promise<void> = Promise.resolve();
export function acquireLock(): Promise<() => void> {
  let release!: () => void;
  const next = new Promise<void>((resolve) => (release = resolve));
  const wait = lockTail;
  lockTail = lockTail.then(() => next);
  let released = false;
  return wait.then(() => () => {
    if (!released) {
      released = true;
      release();
    }
  });
}
