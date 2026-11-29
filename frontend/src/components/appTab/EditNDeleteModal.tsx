import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet, TouchableWithoutFeedback } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface EditNDeleteModalProps {
  isVisible: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  position: { x: number; y: number };
}

const EditNDeleteModal: React.FC<EditNDeleteModalProps> = ({
  isVisible,
  onClose,
  onEdit,
  onDelete,
  position,
}) => {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Modal
      animationType="fade"
      transparent={true}
      visible={isVisible}
      onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContainer, { top: position.y, left: position.x}]}>
            <TouchableOpacity
              style={styles.option}
              onPress={() => {
                onEdit();
                onClose();
              }}>
              <Ionicons name="create" size={24} color={themeColors.text} />
              <Text style={styles.optionText}>Edit</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.option}
              onPress={() => {
                onDelete();
                onClose();
              }}>
              <Ionicons name="trash" size={24} color={themeColors.danger} />
              <Text style={styles.delText}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  modalOverlay: {
    flex: 1,
    // justifyContent: 'center',
    // alignItems: 'center',
    backgroundColor: themeColors.overlay,
  },
  modalContainer: {
    backgroundColor: themeColors.surface,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    position: 'absolute',
    width: 150,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    width: '100%',
  },
  optionText: {
    marginLeft: 10,
    fontSize: 18,
    color: themeColors.text
  },
  delText: {
    marginLeft: 10,
    fontSize: 18,
    color: themeColors.danger
  },
});

export default EditNDeleteModal;
