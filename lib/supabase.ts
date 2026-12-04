import { Platform } from "react-native";
import { createClient } from "@supabase/supabase-js";
import type * as SecureStoreTypes from "expo-secure-store";

// Lazy-load expo-secure-store with safe Web localStorage / in-memory fallback.
const _memStore = new Map<string, string>();
let _secureStore: typeof SecureStoreTypes | null | undefined;

function getSecureStore(): typeof SecureStoreTypes | null {
  if (Platform.OS === "web") return null;
  if (_secureStore !== undefined) return _secureStore;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    _secureStore = require("expo-secure-store") as typeof SecureStoreTypes;
  } catch {
    _secureStore = null;
  }
  return _secureStore;
}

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

function getUtf8ByteLength(str: string): number {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      // Surrogate pair (4 UTF-8 bytes)
      bytes += 4;
      i++;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function splitByUtf8Bytes(str: string, maxBytes: number): string[] {
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;

  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    let charStr = str[i];
    let charBytes = 1;

    if (code <= 0x7f) {
      charBytes = 1;
    } else if (code <= 0x7ff) {
      charBytes = 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      charStr = str.slice(i, i + 2);
      charBytes = 4;
      i++;
    } else {
      charBytes = 3;
    }

    if (currentBytes + charBytes > maxBytes && current.length > 0) {
      chunks.push(current);
      current = charStr;
      currentBytes = charBytes;
    } else {
      current += charStr;
      currentBytes += charBytes;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

async function safeGetItemAsync(key: string): Promise<string | null> {
  const webStore = getWebStorage();
  if (webStore) {
    try {
      return webStore.getItem(key);
    } catch {
      return _memStore.get(key) ?? null;
    }
  }

  const store = getSecureStore();
  if (!store) return _memStore.get(key) ?? null;
  try {
    return await store.getItemAsync(key);
  } catch {
    return _memStore.get(key) ?? null;
  }
}

async function safeSetItemAsync(key: string, value: string): Promise<void> {
  const webStore = getWebStorage();
  if (webStore) {
    try {
      webStore.setItem(key, value);
      return;
    } catch {
      _memStore.set(key, value);
      return;
    }
  }

  const store = getSecureStore();
  if (!store) {
    _memStore.set(key, value);
    return;
  }
  try {
    const options =
      typeof store.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY === "number"
        ? { keychainAccessible: store.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }
        : undefined;
    await store.setItemAsync(key, value, options);
  } catch {
    _memStore.set(key, value);
  }
}

async function safeDeleteItemAsync(key: string): Promise<void> {
  const webStore = getWebStorage();
  if (webStore) {
    try {
      webStore.removeItem(key);
    } catch {
      // ignore
    }
    _memStore.delete(key);
    return;
  }

  const store = getSecureStore();
  if (!store) {
    _memStore.delete(key);
    return;
  }
  try {
    await store.deleteItemAsync(key);
  } catch {
    // ignore
  }
  _memStore.delete(key);
}

// LargeSecureStore adapter: expo-secure-store has a 2048-byte UTF-8 limit per key.
// Supabase session tokens exceed this, so we chunk by UTF-8 bytes and always clean up stale chunks.
const CHUNK_BYTE_LIMIT = 1850;

const LargeSecureStore = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === "web") {
      return safeGetItemAsync(key);
    }
    const chunkCount = await safeGetItemAsync(`${key}.chunkCount`);
    if (chunkCount == null) {
      return safeGetItemAsync(key);
    }
    const count = parseInt(chunkCount, 10);
    if (!Number.isFinite(count) || count <= 0) {
      return safeGetItemAsync(key);
    }
    const chunks: string[] = [];
    for (let i = 0; i < count; i++) {
      const chunk = await safeGetItemAsync(`${key}.chunk.${i}`);
      if (chunk == null) return null;
      chunks.push(chunk);
    }
    return chunks.join("");
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === "web") {
      await safeSetItemAsync(key, value);
      return;
    }

    const prevCountStr = await safeGetItemAsync(`${key}.chunkCount`);
    const prevCount = prevCountStr ? parseInt(prevCountStr, 10) : 0;

    if (getUtf8ByteLength(value) <= CHUNK_BYTE_LIMIT) {
      await safeSetItemAsync(key, value);
      // Clean up ALL previously stored chunk fragments
      if (Number.isFinite(prevCount) && prevCount > 0) {
        for (let i = 0; i < prevCount; i++) {
          await safeDeleteItemAsync(`${key}.chunk.${i}`);
        }
      }
      await safeDeleteItemAsync(`${key}.chunkCount`);
      return;
    }

    const chunks = splitByUtf8Bytes(value, CHUNK_BYTE_LIMIT);
    for (let i = 0; i < chunks.length; i++) {
      await safeSetItemAsync(`${key}.chunk.${i}`, chunks[i]);
    }
    await safeSetItemAsync(`${key}.chunkCount`, String(chunks.length));
    // Delete any excess stale chunks if value shrank
    if (Number.isFinite(prevCount) && prevCount > chunks.length) {
      for (let i = chunks.length; i < prevCount; i++) {
        await safeDeleteItemAsync(`${key}.chunk.${i}`);
      }
    }
    await safeDeleteItemAsync(key);
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === "web") {
      await safeDeleteItemAsync(key);
      return;
    }
    const chunkCount = await safeGetItemAsync(`${key}.chunkCount`);
    if (chunkCount != null) {
      const count = parseInt(chunkCount, 10);
      if (Number.isFinite(count) && count > 0) {
        for (let i = 0; i < count; i++) {
          await safeDeleteItemAsync(`${key}.chunk.${i}`);
        }
      }
      await safeDeleteItemAsync(`${key}.chunkCount`);
    }
    await safeDeleteItemAsync(key);
  },
};

const supabaseUrl =
  process.env.EXPO_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
const supabaseAnonKey =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key";

export const isSupabaseConfigured =
  Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL) &&
  Boolean(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) &&
  !supabaseUrl.includes("placeholder.supabase.co");

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: LargeSecureStore,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
