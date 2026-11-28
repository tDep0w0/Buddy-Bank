import "expo-sqlite/localStorage/install";
import { createClient } from "@supabase/supabase-js";
import { Database } from "@/types/database";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { CryptoDigestAlgorithm, digest, getRandomValues } from "expo-crypto";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL as string;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_KEY as string;

// Auth JS expects WebCrypto. Hermes may only expose a partial implementation;
// provide the SHA-256 operation used by PKCE instead of falling back to plain.
if (Platform.OS !== "web") {
  const crypto = globalThis.crypto ?? Object.defineProperty(globalThis, "crypto", { value: {} }).crypto;
  if (!crypto.getRandomValues) Object.defineProperty(crypto, "getRandomValues", { value: getRandomValues });
  if (!crypto.subtle) Object.defineProperty(crypto, "subtle", { value: {
    digest(algorithm: string, input: Uint8Array<ArrayBuffer>) {
      if (algorithm !== "SHA-256") throw new Error("Unsupported digest algorithm.");
      return digest(CryptoDigestAlgorithm.SHA256, input);
    },
  } });
}

export async function updatePasswordWithToken(accessToken: string, password: string) {
  const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
    method: "PUT",
    headers: { apikey: supabaseAnonKey, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!response.ok) throw new Error("Password update failed. Check the password requirements or request a new reset link.");
}

// expo-secure-store allows at most 2048 bytes per value. A Supabase session
// (tokens + user metadata) can exceed that on Android, so split it into
// keychain-safe chunks. The manifest is written last so a torn write is
// treated as "no session" instead of a half-restored one.
const CHUNK_BYTES = 1400;
const encoder = new TextEncoder();

const chunkKey = (key: string, index: number) => `${key}.part${index}`;
const countKey = (key: string) => `${key}.count`;

function splitIntoChunks(value: string): string[] {
  const chunks: string[] = [];
  let current = "";

  for (const char of value) {
    if (encoder.encode(current + char).length > CHUNK_BYTES) {
      chunks.push(current);
      current = char;
    } else {
      current += char;
    }
  }

  if (current.length > 0) chunks.push(current);
  return chunks;
}

async function readNativeSession(key: string): Promise<string | null> {
  const rawCount = await SecureStore.getItemAsync(countKey(key));

  // Legacy single-value session written before chunking was introduced.
  if (rawCount === null) {
    return SecureStore.getItemAsync(key);
  }

  const count = Number(rawCount);
  if (!Number.isInteger(count) || count < 1) {
    await removeNativeSession(key);
    return null;
  }

  const parts: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const part = await SecureStore.getItemAsync(chunkKey(key, index));
    if (part === null) {
      await removeNativeSession(key);
      return null;
    }
    parts.push(part);
  }

  return parts.join("");
}

async function writeNativeSession(key: string, value: string): Promise<void> {
  const chunks = splitIntoChunks(value);
  const previousCount = Number(
    (await SecureStore.getItemAsync(countKey(key))) ?? 0,
  );

  for (let index = 0; index < chunks.length; index += 1) {
    await SecureStore.setItemAsync(chunkKey(key, index), chunks[index]);
  }

  for (let index = chunks.length; index < previousCount; index += 1) {
    await SecureStore.deleteItemAsync(chunkKey(key, index));
  }

  await SecureStore.setItemAsync(countKey(key), String(chunks.length));
  await SecureStore.deleteItemAsync(key);
}

async function removeNativeSession(key: string): Promise<void> {
  const count = Number((await SecureStore.getItemAsync(countKey(key))) ?? 0);

  for (let index = 0; index < count; index += 1) {
    await SecureStore.deleteItemAsync(chunkKey(key, index));
  }

  await SecureStore.deleteItemAsync(countKey(key));
  await SecureStore.deleteItemAsync(key);
}

const nativeStorage = {
  getItem: readNativeSession,
  setItem: writeNativeSession,
  removeItem: removeNativeSession,
};

const storage =
  Platform.OS === "web" && typeof globalThis.localStorage !== "undefined"
    ? globalThis.localStorage
    : nativeStorage;

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    // Native refresh tokens live in the OS keychain/keystore. Web uses the
    // browser's origin-scoped storage because SecureStore is not available.
    storage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: "pkce",
  },
});
