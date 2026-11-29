import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import { View, StyleSheet, Text } from 'react-native';
import { formatCents } from '@/services/money';

type Expense = {
  myCents: number;
  totalCents: number;
};

export default function HeaderExpenses({expense} : {expense: Expense}){
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container}>
      <View style={styles.ele}>
        <Text style={styles.title}>MY EXPENSES</Text>
        <Text style={styles.my}>${formatCents(expense.myCents)}</Text>
      </View>
      <View style={styles.ele}>
        <Text style={styles.title}>TOTAL EXPENSES</Text>
        <Text style={styles.total}>${formatCents(expense.totalCents)}</Text>
      </View>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    marginTop: 12,
  },
  ele: {
    borderWidth: 1,
    borderColor: themeColors.border,
    backgroundColor: themeColors.surface,
    marginHorizontal: 4,
    paddingVertical: 18,
    flex: 1,
    justifyContent: 'center',
    borderRadius: 20,
  },
  title: {
    fontSize: 14,
    color: themeColors.muted,
    fontWeight: '600',
    marginLeft: 16,
    marginBottom: 4,
  },
  my: {
    fontSize: 28,
    color: themeColors.primary,
    fontWeight: '800',
    marginLeft: 16,
  },
  total: {
    fontSize: 28,
    color: themeColors.text,
    fontWeight: '800',
    marginLeft: 16,
  },
});

