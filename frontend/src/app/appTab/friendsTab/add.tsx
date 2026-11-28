import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { router } from "expo-router";
import { randomUUID } from "expo-crypto";
import { Colors } from "../../../constants/colors";
import CustomButton from "../../../components/appTab/Button_friendsTab_add";
import { searchUsers, UserSearchResult } from "@/services/api";
import { sendFriendRequest } from "@/services/friend";
import { useReviewActor } from "@/services/reviewStore";

type ResultUI = UserSearchResult & {
  sending?: boolean;
};

function requestLabel(status: UserSearchResult["status"]) {
  if (status === "friend") return { type: "Friends" as const, label: "Friends", enabled: false };
  if (status === "pending_outgoing" || status === "requested") return { type: "Sent" as const, label: "Sent", enabled: false };
  if (status === "pending_incoming") return { type: "Add" as const, label: "Review request", enabled: true };
  return { type: "Add" as const, label: "Add", enabled: true };
}

export default function AddFriendScreen() {
  const userId = useReviewActor();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<ResultUI[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchSeq = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 400);
    return () => clearTimeout(t);
  }, [query]);

  const runSearch = useCallback(async (q: string) => {
    if (q.length < 2) {
      searchSeq.current += 1;
      setResults([]);
      setSearched(false);
      setError(null);
      setLoading(false);
      return;
    }

    const seq = ++searchSeq.current;
    setError(null);
    setLoading(true);
    try {
      const users = await searchUsers(q);
      if (seq !== searchSeq.current) return;
      setResults(users as ResultUI[]);
      setSearched(true);
    } catch (e: any) {
      if (seq !== searchSeq.current) return;
      setResults([]);
      setSearched(false);
      setError(e?.message ?? "Please try again.");
    } finally {
      if (seq === searchSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    runSearch(debounced);
  }, [debounced, runSearch]);

  const handleAdd = async (item: ResultUI) => {
    if (!userId) return;
    if (item.status === "pending_incoming") {
      router.push("/appTab/friendsTab/requests");
      return;
    }
    if (!requestLabel(item.status).enabled) return;
    setResults((prev) =>
      prev.map((r) => (r.id === item.id ? { ...r, sending: true } : r)),
    );
    try {
      await sendFriendRequest(item.id, userId, randomUUID());
      setResults((prev) =>
        prev.map((r) =>
          r.id === item.id ? { ...r, status: "pending_outgoing", sending: false } : r,
        ),
      );
    } catch (e: any) {
      Alert.alert("Unable to send request", e?.message ?? "Please try again.");
      setResults((prev) =>
        prev.map((r) => (r.id === item.id ? { ...r, sending: false } : r)),
      );
    }
  };

  const renderButton = (item: ResultUI) => {
    const { type, label, enabled } = requestLabel(item.status);
    return (
      <CustomButton
        type={type}
        title={label}
        disabled={!enabled || !!item.sending}
        onPress={() => void handleAdd(item)}
      />
    );
  };

  return (
    <View style={styles.container}>
      <TextInput
        placeholder="Search by name or username"
        placeholderTextColor="#999"
        style={styles.search}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        returnKeyType="search"
      />

      {loading ? (
        <ActivityIndicator color={Colors.primary} style={{ marginTop: 16 }} />
      ) : null}

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => runSearch(debounced)}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.info}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {(item.realname || item.username || "?").charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>
                    {item.realname || item.username}
                  </Text>
                  <Text style={styles.username}>@{item.username}</Text>
                </View>
              </View>

              {renderButton(item)}
            </View>
          )}
          ListEmptyComponent={
            searched && debounced.length >= 2 ? (
              <Text style={styles.empty}>No users found.</Text>
            ) : null
          }
        />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    padding: 16,
  },
  search: {
    backgroundColor: "#1e2b24",
    borderRadius: 12,
    padding: 12,
    color: "white",
    marginBottom: 16,
  },
  card: {
    backgroundColor: "#16231c",
    padding: 14,
    borderRadius: 14,
    marginBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  info: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    marginRight: 8,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#22c55e",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarText: {
    color: "white",
    fontWeight: "700",
  },
  name: {
    color: "white",
    fontSize: 16,
    fontWeight: "600",
  },
  username: {
    color: "#9ca3af",
    fontSize: 13,
    marginTop: 2,
  },
  empty: {
    color: Colors.textGray,
    textAlign: "center",
    paddingTop: 24,
  },
  errorBox: {
    backgroundColor: "#3a1d1d",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    color: "#ffb4b4",
    fontSize: 13,
  },
  retryText: {
    color: Colors.primary,
    fontWeight: "700",
    marginTop: 6,
  },
});
