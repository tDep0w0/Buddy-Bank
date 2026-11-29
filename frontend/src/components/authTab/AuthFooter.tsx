import type { ThemeColors } from "@/theme/tokens";
import { useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

interface AuthFooterProps {
  question: string;
  actionText: string;
  onActionPress: () => void;
}

const AuthFooter: React.FC<AuthFooterProps> = ({ question, actionText, onActionPress }) => {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.container}>
      <Text style={styles.text}>{question}</Text>
      <TouchableOpacity onPress={onActionPress}>
        <Text style={styles.link}> {actionText}</Text>
      </TouchableOpacity>
    </View>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 28,
  },
  text: {
    color: themeColors.muted,
    fontSize: 15,
  },
  link: {
    color: themeColors.primary,
    fontWeight: 'bold',
    fontSize: 15,
  },
});

export default AuthFooter;
