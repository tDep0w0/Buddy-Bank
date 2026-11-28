import "expo-sqlite/localStorage/install";
import { createClient } from "@supabase/supabase-js";
import { Database } from "@/types/database";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL as string;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_KEY as string;

export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    // Native refresh tokens live in the OS keychain/keystore. Web uses the
    // browser's origin-scoped storage because SecureStore is not available.
    storage: Platform.OS === "web"
      ? localStorage
      : {
          getItem: (key) => SecureStore.getItemAsync(key),
          setItem: (key, value) => SecureStore.setItemAsync(key, value),
          removeItem: (key) => SecureStore.deleteItemAsync(key),
        },
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
