import { Platform } from "react-native";
import type { SQLiteDatabase } from "expo-sqlite";
import type { CachedRecipeRow, PantryIngredientRow } from "@/types/index";

// ─── Database version — bump this to trigger future migrations ───────────────
const DB_VERSION = 2;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

let _db: SQLiteDatabase | null = null;
let _dbPromise: Promise<SQLiteDatabase> | null = null;
let _nativeUnavailable = false;

// In-memory fallback store when the native ExpoSQLite binary is missing (or on Web)
const _memRecipes = new Map<string, CachedRecipeRow>();
const _memPantry = new Map<string, PantryIngredientRow>();
const _memMeta = new Map<string, string>();
const _memSaved = new Map<string, CachedRecipeRow>();

const WEB_STORAGE_KEYS = {
  saved: "putahe.db.saved_recipes.v1",
  pantry: "putahe.db.pantry_ingredients.v1",
  meta: "putahe.db.meta.v1",
} as const;

let _webHydrated = false;

function getWebStorage(): Storage | null {
  if (Platform.OS !== "web") return null;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Private browsing or SSR
  }
  return null;
}

function hydrateWebStoreOnce(): void {
  if (_webHydrated) return;
  _webHydrated = true;
  const storage = getWebStorage();
  if (!storage) return;

  try {
    const rawSaved = storage.getItem(WEB_STORAGE_KEYS.saved);
    if (rawSaved) {
      const entries = JSON.parse(rawSaved) as [string, CachedRecipeRow][];
      for (const [k, v] of entries) {
        if (k && v) _memSaved.set(k, v);
      }
    }
  } catch {
    // ignore corrupt storage
  }

  try {
    const rawPantry = storage.getItem(WEB_STORAGE_KEYS.pantry);
    if (rawPantry) {
      const entries = JSON.parse(rawPantry) as [string, PantryIngredientRow][];
      for (const [k, v] of entries) {
        if (k && v) _memPantry.set(k, v);
      }
    }
  } catch {
    // ignore corrupt storage
  }

  try {
    const rawMeta = storage.getItem(WEB_STORAGE_KEYS.meta);
    if (rawMeta) {
      const entries = JSON.parse(rawMeta) as [string, string][];
      for (const [k, v] of entries) {
        if (k && typeof v === "string") _memMeta.set(k, v);
      }
    }
  } catch {
    // ignore corrupt storage
  }
}

function persistWebStore(bucket: "saved" | "pantry" | "meta"): void {
  const storage = getWebStorage();
  if (!storage) return;
  try {
    if (bucket === "saved") {
      storage.setItem(
        WEB_STORAGE_KEYS.saved,
        JSON.stringify([..._memSaved.entries()])
      );
    } else if (bucket === "pantry") {
      storage.setItem(
        WEB_STORAGE_KEYS.pantry,
        JSON.stringify([..._memPantry.entries()])
      );
    } else if (bucket === "meta") {
      storage.setItem(
        WEB_STORAGE_KEYS.meta,
        JSON.stringify([..._memMeta.entries()])
      );
    }
  } catch {
    // Ignore quota exceeded or private browsing errors
  }
}

const memoryDb = {
  async execAsync(_source: string): Promise<void> {
    // No-op for DDL in memory mode
  },
  async runAsync(source: string, params: unknown[] = []): Promise<unknown> {
    const sql = source.trim().toUpperCase();
    if (sql.startsWith("INSERT OR REPLACE INTO CACHED_RECIPES")) {
      const [
        id,
        title,
        category,
        area,
        instructions,
        thumbnail,
        ingredients,
        sourceUrl,
        cached_at,
      ] = params as [
        string,
        string,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        number,
      ];
      _memRecipes.set(id, {
        id,
        title,
        category,
        area,
        instructions,
        thumbnail,
        ingredients,
        source: sourceUrl,
        cached_at,
      });
    } else if (sql.startsWith("INSERT OR REPLACE INTO SAVED_RECIPES")) {
      const [
        id,
        title,
        category,
        area,
        instructions,
        thumbnail,
        ingredients,
        sourceUrl,
        saved_at,
      ] = params as [
        string,
        string,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        number,
      ];
      _memSaved.set(id, {
        id,
        title,
        category,
        area,
        instructions,
        thumbnail,
        ingredients,
        source: sourceUrl,
        cached_at: saved_at,
      });
      persistWebStore("saved");
    } else if (sql.startsWith("DELETE FROM SAVED_RECIPES")) {
      if (params.length === 0 || sql.includes("WHERE 1=1")) {
        _memSaved.clear();
      } else {
        const [id] = params as [string];
        _memSaved.delete(id);
      }
      persistWebStore("saved");
    } else if (sql.startsWith("DELETE FROM CACHED_RECIPES")) {
      if (params.length === 0 || sql.includes("WHERE 1=1")) {
        _memRecipes.clear();
      } else {
        const [cutoff] = params as [number];
        for (const [k, v] of _memRecipes.entries()) {
          if (v.cached_at < cutoff) _memRecipes.delete(k);
        }
      }
    } else if (sql.startsWith("INSERT OR REPLACE INTO PANTRY_INGREDIENTS")) {
      const [id, name, normalized_key, quantity, unit, is_active, added_at] =
        params as [
          string,
          string,
          string,
          string | null,
          string | null,
          number,
          number,
        ];
      _memPantry.set(id, {
        id,
        name,
        normalized_key,
        quantity,
        unit,
        is_active: is_active ? 1 : 0,
        added_at,
      });
      persistWebStore("pantry");
    } else if (sql.startsWith("INSERT INTO PANTRY_INGREDIENTS")) {
      const [id, name, normalized_key, quantity, unit, added_at] = params as [
        string,
        string,
        string,
        string | null,
        string | null,
        number,
      ];
      _memPantry.set(id, {
        id,
        name,
        normalized_key,
        quantity,
        unit,
        is_active: 1,
        added_at,
      });
      persistWebStore("pantry");
    } else if (sql.startsWith("DELETE FROM PANTRY_INGREDIENTS")) {
      if (params.length === 0 || sql.includes("WHERE 1=1")) {
        _memPantry.clear();
      } else {
        const [id] = params as [string];
        _memPantry.delete(id);
      }
      persistWebStore("pantry");
    } else if (sql.startsWith("DELETE FROM DB_META")) {
      if (sql.includes("KEY != 'VERSION'")) {
        const version = _memMeta.get("version");
        _memMeta.clear();
        if (version !== undefined) _memMeta.set("version", version);
      } else if (params.length > 0) {
        const [key] = params as [string];
        _memMeta.delete(key);
      } else {
        _memMeta.clear();
      }
      persistWebStore("meta");
    } else if (sql.startsWith("UPDATE PANTRY_INGREDIENTS")) {
      const [id] = params as [string];
      const existing = _memPantry.get(id);
      if (existing) {
        existing.is_active = existing.is_active === 1 ? 0 : 1;
        persistWebStore("pantry");
      }
    } else if (
      sql.startsWith("INSERT INTO DB_META") ||
      sql.startsWith("INSERT OR REPLACE INTO DB_META")
    ) {
      const [key, value] = params as [string, string];
      _memMeta.set(key, value);
      persistWebStore("meta");
    }
    return { changes: 1, lastInsertRowId: 0 };
  },
  async getFirstAsync<T>(
    source: string,
    params: unknown[] = []
  ): Promise<T | null> {
    const sql = source.trim().toUpperCase();
    if (sql.includes("FROM CACHED_RECIPES WHERE ID =")) {
      const [id] = params as [string];
      return (_memRecipes.get(id) as unknown as T) ?? null;
    }
    if (sql.includes("FROM SAVED_RECIPES WHERE ID =")) {
      const [id] = params as [string];
      return (_memSaved.get(id) as unknown as T) ?? null;
    }
    if (sql.includes("FROM DB_META WHERE KEY =")) {
      const [key] = params as [string];
      const val = _memMeta.get(key);
      return val !== undefined ? ({ value: val } as unknown as T) : null;
    }
    return null;
  },
  async getAllAsync<T>(
    source: string,
    params: unknown[] = []
  ): Promise<T[]> {
    const sql = source.trim().toUpperCase();
    if (sql.includes("FROM PANTRY_INGREDIENTS")) {
      return [..._memPantry.values()].sort(
        (a, b) => b.added_at - a.added_at
      ) as unknown as T[];
    }
    if (sql.includes("FROM SAVED_RECIPES")) {
      return [..._memSaved.values()].sort(
        (a, b) => b.cached_at - a.cached_at
      ) as unknown as T[];
    }
    if (sql.includes("FROM CACHED_RECIPES WHERE TITLE LIKE")) {
      const [pattern] = params as [string];
      const needle = (pattern ?? "").replace(/%/g, "").toLowerCase();
      return [..._memRecipes.values()]
        .filter((r) => r.title.toLowerCase().includes(needle))
        .sort((a, b) => a.title.localeCompare(b.title)) as unknown as T[];
    }
    return [];
  },
} as unknown as SQLiteDatabase;

export async function getDb(): Promise<SQLiteDatabase> {
  if (_db) return _db;
  if (_nativeUnavailable || Platform.OS === "web") {
    _nativeUnavailable = true;
    hydrateWebStoreOnce();
    return memoryDb;
  }
  if (_dbPromise) return _dbPromise;

  _dbPromise = (async () => {
    try {
      // Lazy-require expo-sqlite so a missing native module does not crash at bundle load time
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const SQLite = require("expo-sqlite") as typeof import("expo-sqlite");
      const opened = await SQLite.openDatabaseAsync("putahe.db");
      _db = opened;
      return opened;
    } catch {
      _nativeUnavailable = true;
      return memoryDb;
    } finally {
      _dbPromise = null;
    }
  })();

  return _dbPromise;
}

// ─── Schema ───────────────────────────────────────────────────────────────────

const CREATE_CACHED_RECIPES = `
  CREATE TABLE IF NOT EXISTS cached_recipes (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    category    TEXT,
    area        TEXT,
    instructions TEXT,
    thumbnail   TEXT,
    ingredients TEXT,
    source      TEXT,
    cached_at   INTEGER NOT NULL
  );
`;

const CREATE_PANTRY_INGREDIENTS = `
  CREATE TABLE IF NOT EXISTS pantry_ingredients (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    normalized_key TEXT NOT NULL,
    quantity       TEXT,
    unit           TEXT,
    is_active      INTEGER NOT NULL DEFAULT 1,
    added_at       INTEGER NOT NULL
  );
`;

const CREATE_DB_META = `
  CREATE TABLE IF NOT EXISTS db_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

const CREATE_SAVED_RECIPES = `
  CREATE TABLE IF NOT EXISTS saved_recipes (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    category    TEXT,
    area        TEXT,
    instructions TEXT,
    thumbnail   TEXT,
    ingredients TEXT,
    source      TEXT,
    cached_at   INTEGER NOT NULL
  );
`;

// ─── Init ─────────────────────────────────────────────────────────────────────

export async function initDatabase(): Promise<void> {
  const db = await getDb();

  // Enable WAL mode on native SQLite for faster, safer concurrent reads/writes
  if (!_nativeUnavailable) {
    try {
      await db.execAsync("PRAGMA journal_mode = WAL;");
    } catch {
      // Ignore on environments that do not support WAL
    }
  }

  // Create tables
  await db.execAsync(CREATE_CACHED_RECIPES);
  await db.execAsync(CREATE_PANTRY_INGREDIENTS);
  await db.execAsync(CREATE_DB_META);
  await db.execAsync(CREATE_SAVED_RECIPES);

  // Prune stale recipe cache entries older than 7 days
  try {
    await db.runAsync("DELETE FROM cached_recipes WHERE cached_at < ?", [
      Date.now() - CACHE_TTL_MS,
    ]);
  } catch {
    // non-fatal
  }

  // Simple version tracking for future migrations
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM db_meta WHERE key = ?",
    ["version"]
  );

  if (!row) {
    await db.runAsync(
      "INSERT INTO db_meta (key, value) VALUES (?, ?)",
      ["version", String(DB_VERSION)]
    );
  } else if (Number(row.value) < DB_VERSION) {
    // v2 migration: flush stale cached_recipes from v1 so refreshed recipe photos load cleanly
    try {
      await db.runAsync("DELETE FROM cached_recipes WHERE 1=1");
      await db.runAsync(
        "INSERT OR REPLACE INTO db_meta (key, value) VALUES (?, ?)",
        ["version", String(DB_VERSION)]
      );
    } catch {
      // non-fatal
    }
  }
}

/**
 * Batch-upsert cached recipes inside a single SQLite transaction (1 fsync instead of N).
 */
export async function saveCachedRecipesBatch(
  rows: CachedRecipeRow[]
): Promise<void> {
  if (rows.length === 0) return;
  const db = await getDb();
  const upsertOne = async (row: CachedRecipeRow) => {
    await db.runAsync(
      `INSERT OR REPLACE INTO cached_recipes
       (id, title, category, area, instructions, thumbnail, ingredients, source, cached_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.title,
        row.category,
        row.area,
        row.instructions,
        row.thumbnail,
        row.ingredients,
        row.source,
        row.cached_at,
      ]
    );
  };

  if (!_nativeUnavailable && typeof db.withTransactionAsync === "function") {
    await db.withTransactionAsync(async () => {
      for (const row of rows) {
        await upsertOne(row);
      }
    });
  } else {
    for (const row of rows) {
      await upsertOne(row);
    }
  }
}

/**
 * Wipe all user-scoped local SQLite/in-memory tables (used on sign-out and account deletion)
 * so no companion, pantry, saved/snapped recipes, or local forum state leaks across accounts.
 */
export async function clearAllLocalUserData(): Promise<void> {
  const db = await getDb();
  await db.runAsync("DELETE FROM pantry_ingredients WHERE 1=1");
  await db.runAsync("DELETE FROM saved_recipes WHERE 1=1");
  await db.runAsync("DELETE FROM cached_recipes WHERE 1=1");
  await db.runAsync("DELETE FROM db_meta WHERE key != 'version'");
}
