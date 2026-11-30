import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { calendarDate, localCalendarDate } from "@/services/expenseDate";

export default function OccurrenceDatePicker({ value, onChange, disabled, label = "Expense date" }: {
  value: string | null; onChange: (date: string | null) => void; disabled?: boolean; label?: string;
}) {
  const styles = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  return <>
    <Pressable accessibilityRole="button" disabled={disabled} onPress={() => setOpen(true)}>
      <Text style={styles.action}>{label}: {value ?? "Not specified"}</Text>
    </Pressable>
    {open && !disabled ? <Calendar initial={value} close={() => setOpen(false)} save={(day) => { onChange(day); setOpen(false); }} /> : null}
  </>;
}

function Calendar({ initial, close, save }: { initial: string | null; close: () => void; save: (date: string | null) => void }) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [value, setValue] = useState(initial ?? "");
  const [month, setMonth] = useState((initial ?? localCalendarDate()).slice(0, 7));
  const first = calendarDate(`${month}-01`)!;
  const shift = (delta: number) => {
    const next = new Date(first);
    next.setUTCMonth(next.getUTCMonth() + delta);
    if (next.getUTCFullYear() >= 1 && next.getUTCFullYear() <= 9999) setMonth(next.toISOString().slice(0, 7));
  };
  const end = new Date(first);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <View style={styles.overlay}><View style={styles.panel}>
      <Text style={styles.text}>Expense occurrence date</Text>
      <TextInput accessibilityLabel="Date YYYY-MM-DD" placeholder="YYYY-MM-DD" placeholderTextColor={themeColors.placeholder}
        autoCorrect={false} maxLength={10} style={styles.input} value={value} onChangeText={(day) => {
          setValue(day);
          if (calendarDate(day)) setMonth(day.slice(0, 7));
        }} />
      <View style={styles.row}>
        <Pressable accessibilityRole="button" onPress={() => shift(-1)}><Text style={styles.action}>Previous</Text></Pressable>
        <Text style={styles.text}>{month}</Text>
        <Pressable accessibilityRole="button" onPress={() => shift(1)}><Text style={styles.action}>Next</Text></Pressable>
      </View>
      <View style={styles.days}>
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => <Text key={day} style={styles.day}>{day}</Text>)}
        {Array.from({ length: first.getUTCDay() }, (_, index) => <View key={`blank-${index}`} style={styles.day} />)}
        {Array.from({ length: end.getUTCDate() }, (_, index) => {
          const iso = `${month}-${String(index + 1).padStart(2, "0")}`;
          return <Pressable key={iso} style={styles.day} accessibilityRole="button" accessibilityLabel={iso}
            accessibilityState={{ selected: iso === value }} onPress={() => setValue(iso)}>
            <Text style={iso === value ? styles.selected : styles.text}>{index + 1}</Text>
          </Pressable>;
        })}
      </View>
      <View style={styles.row}>
        <Pressable onPress={close}><Text style={styles.action}>Cancel</Text></Pressable>
        <Pressable onPress={() => save(null)}><Text style={styles.action}>Clear date</Text></Pressable>
        <Pressable disabled={!calendarDate(value)} onPress={() => save(value)}><Text style={calendarDate(value) ? styles.action : styles.text}>Use date</Text></Pressable>
      </View>
    </View></View>
  </Modal>;
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: themeColors.overlay, justifyContent: "center", padding: 16 },
  panel: { backgroundColor: themeColors.surface, padding: 16, borderRadius: 12, gap: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  days: { flexDirection: "row", flexWrap: "wrap" },
  day: { width: "14.28%", minHeight: 36, alignItems: "center", justifyContent: "center", textAlign: "center", color: themeColors.muted },
  action: { color: themeColors.primary, paddingVertical: 12, fontWeight: "700" },
  text: { color: themeColors.text }, selected: { color: themeColors.primary, fontWeight: "800" },
  input: { color: themeColors.text, borderWidth: 1, borderColor: themeColors.border, padding: 10 },
});
