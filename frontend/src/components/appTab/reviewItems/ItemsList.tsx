import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert } from "react-native";
import SectionTitle from "./SectionTitle";
import ItemRow from "./ItemRow";
import { router } from "expo-router";
import { reviewStore } from "@/services/reviewStore";
import { assignBatch, needsAllocationWarning, toggleId } from "@/services/reviewItemSelection";
import type { ReviewItem, ReviewMember } from "@/services/receiptDrafts";

type Props = { items: ReviewItem[]; members: ReviewMember[]; draftId: string };

export default function ItemsList({ items, members, draftId }: Props) {
  const styles = useThemedStyles(createStyles);
  const [batch, setBatch] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<Set<string>>(new Set());
  const assign = () => {
    if (!targets.size || !selected.size) return;
    const apply = () => reviewStore.changeItems(draftId, (rows) => assignBatch(rows, selected, targets));
    if (needsAllocationWarning(items, selected)) {
      Alert.alert("Replace allocations?", `Reassign ${selected.size} selected item(s) to ${targets.size} participant(s)? Existing exact amounts will be cleared.`, [
        { text: "Cancel" }, { text: "Replace", style: "destructive", onPress: apply },
      ]);
    } else apply();
    setBatch(false); setSelected(new Set()); setTargets(new Set());
  };

  return (
    <View>
      <View style={styles.headerRow}>
        <SectionTitle>Items</SectionTitle>
        <TouchableOpacity onPress={() => router.push({ pathname: "/otherTab/review-item/add-missing-item", params: { draftId } })}>
          <Text style={styles.addLink}>+ Add item</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => setBatch(!batch)}><Text style={styles.addLink}>{batch ? `Cancel · ${selected.size} selected` : "Batch assign"}</Text></TouchableOpacity>
        {batch ? <TouchableOpacity disabled={!items.length} onPress={() => setSelected(selected.size === items.length ? new Set() : new Set(items.map((item) => item.id)))}>
          <Text style={styles.addLink}>{selected.size === items.length ? "Deselect all" : "Select all"}</Text>
        </TouchableOpacity> : null}
      </View>
      {batch ? <View style={styles.batch}>
        <Text style={styles.hint}>Assign selected items to:</Text>
        <View style={styles.wrap}>
          {members.map((member) => (
            <TouchableOpacity key={member.id} onPress={() => setTargets(toggleId(targets, member.id))} accessibilityState={{ selected: targets.has(member.id) }}>
              <Text style={[styles.chip, targets.has(member.id) && styles.chipOn]}>{member.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity disabled={!selected.size || !targets.size} onPress={assign}><Text style={styles.addLink}>Apply to {selected.size} item(s)</Text></TouchableOpacity>
      </View> : null}
      {items.map((item) => (
        <View key={item.id}>
          <TouchableOpacity disabled={!batch} onPress={() => setSelected(toggleId(selected, item.id))} style={styles.rowWrap}>
            {batch ? <Text style={styles.check}>{selected.has(item.id) ? "☑" : "☐"}</Text> : null}
            <ItemRow item={item} onEdit={() => { if (!batch) router.push({ pathname: "/otherTab/review-item/edit-item", params: { draftId, itemId: item.id } }); }} />
          </TouchableOpacity>
          {!batch ? <TouchableOpacity onPress={() => Alert.alert("Remove item?", `Remove ${item.name} from this receipt?`, [
            { text: "Cancel", style: "cancel" },
            { text: "Remove", style: "destructive", onPress: () => reviewStore.changeItems(draftId, (rows) => rows.filter((row) => row.id !== item.id)) },
          ])} style={styles.remove}><Text style={styles.removeText}>Remove item</Text></TouchableOpacity> : null}
        </View>
      ))}
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  addLink: { color: themeColors.primary, fontWeight: "700" },
  batch: { backgroundColor: themeColors.surface, borderRadius: 12, padding: 12, marginBottom: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 },
  chip: { color: themeColors.muted, borderWidth: 1, borderColor: themeColors.border, padding: 8, borderRadius: 8 },
  chipOn: { color: themeColors.text, borderColor: themeColors.primary },
  hint: { color: themeColors.muted },
  check: { color: themeColors.text, fontSize: 20 },
  rowWrap: { flexDirection: "row", alignItems: "center" },
  remove: { alignSelf: "flex-end", paddingHorizontal: 8, paddingBottom: 8 },
  removeText: { color: themeColors.danger, fontSize: 12 },
});
