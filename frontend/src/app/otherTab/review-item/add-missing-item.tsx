import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useState } from "react";
import {
  View,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  Image,
  Alert,
} from "react-native";
import SectionTitle from "@/components/appTab/reviewItems/SectionTitle";
import { router } from "expo-router";
import { useRouteReviewDraft, reviewStore } from "@/services/reviewStore";
import type { ReviewMember } from "@/services/receiptDrafts";
import { randomUUID } from "expo-crypto";
import { parseMoneyToCents } from "@/services/money";

type Row = { id: string; name: string; included: boolean };

export default function AddMissingItemScreen() {
  const styles = useThemedStyles(createStyles);
  const { id, draft } = useRouteReviewDraft();
  if (!draft || draft.confirmed) return <View style={styles.screen}><Text style={styles.label}>This receipt draft is no longer available.</Text></View>;
  return <AddMissingItemForm key={id} draftId={id} members={draft.members} />;
}

function AddMissingItemForm({ draftId, members }: { draftId: string; members: ReviewMember[] }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [name, setName] = useState("");
  const [price, setPrice] = useState<string>("0");
  const [rows, setRows] = useState<Row[]>(
    members.map((m) => ({
      id: m.id,
      name: m.name,
      included: false,
    })),
  );

  const toggleRow = (id: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, included: !r.included } : r)),
    );
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.label}>Item Name</Text>
        <TextInput
          placeholder="e.g. Extra Chips"
          placeholderTextColor={themeColors.placeholder}
          value={name}
          onChangeText={setName}
          style={styles.input}
        />

        <Text style={[styles.label, { marginTop: 14 }]}>Price</Text>
        <View style={styles.inputRow}>
          <Text style={styles.prefix}>$</Text>
          <TextInput
            keyboardType="decimal-pad"
            value={price}
            onChangeText={setPrice}
            style={[
              styles.input,
              {
                flex: 1,
                marginTop: 0,
                backgroundColor: "transparent",
                borderWidth: 0,
              },
            ]}
          />
        </View>

        <View style={{ height: 12 }} />
        <SectionTitle>SPLIT BREAKDOWN</SectionTitle>

        <View>
          {rows.map((r) => (
            <View key={r.id} style={styles.row}>
              <TouchableOpacity
                onPress={() => toggleRow(r.id)}
                style={[styles.radio, r.included && styles.radioOn]}
              />
              <Image
                source={require("../../../../assets/images/default_ava.jpg")}
                style={styles.avatarSmall}
              />
              <Text style={styles.rowName}>{r.name}</Text>

            </View>
          ))}
        </View>

        <View style={{ height: 18 }} />
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          onPress={() => {
            try {
              const includedIds = rows.filter((r) => r.included).map((r) => r.id);
              if (!name.trim() || !includedIds.length) throw new Error("Enter an item name and assign at least one participant.");
               const item = { id: randomUUID(), name: name.trim(), priceCents: parseMoneyToCents(price), sharedWith: includedIds };
               reviewStore.changeItems(draftId, (items) => [...items, item]);
              router.back();
            } catch (error) { Alert.alert("Invalid item", error instanceof Error ? error.message : "Check item details."); }
          }}
          style={styles.primaryBtn}
          activeOpacity={0.9}
        >
          <Text style={styles.plus}>＋</Text>
          <Text style={styles.primaryText}>Add Item</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: themeColors.background },
  content: { paddingHorizontal: 16, paddingBottom: 24 },
  label: { color: themeColors.muted, marginTop: 8, marginBottom: 6 },
  input: {
    backgroundColor: themeColors.surface,
    borderRadius: 12,
    padding: 12,
    color: themeColors.text,
    borderWidth: 1,
    borderColor: themeColors.border,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: themeColors.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: themeColors.border,
  },
  prefix: { color: themeColors.muted, fontSize: 16, marginRight: 6 },
  row: {
    backgroundColor: themeColors.surface,
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: themeColors.border,
    marginBottom: 10,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: themeColors.primary,
    marginRight: 10,
  },
  radioOn: { backgroundColor: themeColors.primary },
  avatarSmall: { width: 24, height: 24, borderRadius: 12, marginRight: 10 },
  rowName: { color: themeColors.text, fontWeight: "600", flex: 1 },
  amountField: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: themeColors.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: themeColors.border,
    paddingHorizontal: 10,
    height: 36,
  },
  currency: { color: themeColors.muted, marginRight: 4 },
  amountInput: { color: themeColors.text, minWidth: 60, textAlign: "right" },
  footer: { padding: 12, backgroundColor: themeColors.background },
  primaryBtn: {
    backgroundColor: themeColors.primary,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  plus: { color: themeColors.onPrimary, fontWeight: "900", marginRight: 8, fontSize: 18 },
  primaryText: { color: themeColors.onPrimary, fontWeight: "800", fontSize: 16 },
});
