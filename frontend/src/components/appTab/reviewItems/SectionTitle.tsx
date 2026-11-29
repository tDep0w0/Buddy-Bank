import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React, { PropsWithChildren } from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function SectionTitle({ children }: PropsWithChildren) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.wrap}>
      <Text style={styles.text}>{children}</Text>
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  wrap: { marginBottom: 8 },
  text: { color: themeColors.muted, fontSize: 12, letterSpacing: 0.4 },
});
