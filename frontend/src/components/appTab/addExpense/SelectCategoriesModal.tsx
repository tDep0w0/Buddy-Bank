import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet, FlatList, ViewStyle, } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/** ------- Types ------- */
export type Category = {
  id: string;
  name: string;
  icon: keyof typeof Ionicons.glyphMap; // Example: 'restaurant-outline'
  tint?: string; // circle background for icon
};

type Props = {
  visible: boolean;
  categories: Category[];       // category array for rendering UI
  selectedId?: string;          // selected id
  onSelect: (id: string) => void; // UI-only: emit to the outside
  onClose: () => void;
  containerStyle?: ViewStyle;   // Optional: Customize further if needed.
};

/** ------- Component ------- */
const SelectCategoriesModal: React.FC<Props> = ({
  visible,
  categories,
  selectedId,
  onSelect,
  onClose,
  containerStyle,
}) => {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const BORDER = themeColors.border;
  const overlayBg = themeColors.overlay;
  const rowDivider = themeColors.divider;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {/* Overlay to close */}
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: overlayBg }]} onPress={onClose} />

      {/* Bottom sheet */}
      <View style={styles.bottomWrap} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: themeColors.surface, borderColor: BORDER }, containerStyle]}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>Select Category</Text>
            <Pressable hitSlop={8} onPress={onClose}>
              <Ionicons name="close" size={20} color={themeColors.text} />
            </Pressable>
          </View>

          {/* List */}
          <FlatList
            data={categories}
            keyExtractor={(item) => item.id}
            ItemSeparatorComponent={() => <View style={[styles.separator, { backgroundColor: rowDivider }]} />}
            renderItem={({ item }) => {
              const selected = item.id === selectedId;
              return (
                <Pressable
                  onPress={() => {
                    onSelect(item.id);                 // UI-only
                    onClose();
                  }}
                  style={[
                    styles.row,
                    selected && styles.rowSelected,
                  ]}
                >
                  {/* The gree highlight bar on the left when selected. */}
                  {selected && <View style={styles.leftAccent} />}

                  {/* Circle Left Icon */}
                  <View
                    style={[
                      styles.iconCircle,
                      { backgroundColor: item.tint ?? 'rgba(255,255,255,0.08)' },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={18}
                      color={themeColors.text}
                    />
                  </View>

                  {/* Name */}
                  <Text style={styles.name}>{item.name}</Text>

                  {/* Check the box on the right if you want to select it. */}
                  {selected && <Ionicons name="checkmark-circle" size={20} color={themeColors.primary} />}
                </Pressable>
              );
            }}
            contentContainerStyle={{ paddingBottom: 8 }}
          />
        </View>
      </View>
    </Modal>
  );
};

export default SelectCategoriesModal;

/** ------- Styles ------- */
const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  bottomWrap: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
  },
  sheet: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    maxHeight: '70%',
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: themeColors.border,
  },
  title: {
    color: themeColors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 64, // Leave space for the icons to be aligned.
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingRight: 14,
    gap: 12,
  },
  rowSelected: {
    backgroundColor: themeColors.selected,
  },
  leftAccent: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 6,
    backgroundColor: themeColors.primary,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginLeft: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    color: themeColors.text,
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
  },
});
