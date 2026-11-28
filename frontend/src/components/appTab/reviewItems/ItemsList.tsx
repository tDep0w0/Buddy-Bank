import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert } from "react-native";
import { Colors } from "@/constants/colors";
import SectionTitle from "./SectionTitle";
import ItemRow from "./ItemRow";
import { router } from "expo-router";
import { reviewStore } from "@/services/reviewStore";
import type { ReviewItem, ReviewMember } from "@/services/receiptDrafts";

type Props = { items: ReviewItem[]; members: ReviewMember[]; draftId: string };

export default function ItemsList({ items, members, draftId }: Props) {
  const [batch, setBatch] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targets, setTargets] = useState<Set<string>>(new Set());
  const toggle = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  };
  const assign = () => {
    if (!targets.size || !selected.size) return;
    const apply = () => reviewStore.changeItems(draftId, (rows) => rows.map((row) => selected.has(row.id)
      ? { ...row, sharedWith: [...targets], mode: "equal", weights: undefined, allocations: undefined }
      : row));
    if (items.some((row) => selected.has(row.id) && row.allocations?.length)) {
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
            <TouchableOpacity key={member.id} onPress={() => setTargets(toggle(targets, member.id))} accessibilityState={{ selected: targets.has(member.id) }}>
              <Text style={[styles.chip, targets.has(member.id) && styles.chipOn]}>{member.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity disabled={!selected.size || !targets.size} onPress={assign}><Text style={styles.addLink}>Apply to {selected.size} item(s)</Text></TouchableOpacity>
      </View> : null}
      {items.map((item) => (
        <View key={item.id}>
          <TouchableOpacity disabled={!batch} onPress={() => setSelected(toggle(selected, item.id))} style={styles.rowWrap}>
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

const styles = StyleSheet.create({
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  addLink: { color: Colors.primary, fontWeight: "700" },
  batch: { backgroundColor: Colors.surface, borderRadius: 12, padding: 12, marginBottom: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 8 },
  chip: { color: Colors.textGray, borderWidth: 1, borderColor: Colors.border, padding: 8, borderRadius: 8 },
  chipOn: { color: "#fff", borderColor: Colors.primary },
  hint: { color: Colors.textGray },
  check: { color: "#fff", fontSize: 20 },
  rowWrap: { flexDirection: "row", alignItems: "center" },
  remove: { alignSelf: "flex-end", paddingHorizontal: 8, paddingBottom: 8 },
  removeText: { color: "#ff8f8f", fontSize: 12 },
});
