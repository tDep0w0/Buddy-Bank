import { Avatar } from "@/components/appTab/common/Avatar";
import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useState } from "react";
import { View, TouchableOpacity, StyleSheet, Text } from "react-native";
import CameraIcon from '../../../assets/images/camera.svg';
import ImagePickerModal from "./PhotoPickerModal";

interface GroupPhotoPickerProps {
  avatarUrl?: string;
  onChangeAvatar: (newUrl: string) => void;
}

export default function GroupPhotoPicker({ avatarUrl, onChangeAvatar }: GroupPhotoPickerProps) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [modalVisible, setModalVisible] = useState(false);

  return (
    <View style={styles.container}>
      <TouchableOpacity onPress={() => setModalVisible(true)} style={styles.touchable}>
        {avatarUrl ? (
          <Avatar uri={avatarUrl} size={100} radius={12} allowLocal fallbackIcon="image-outline" />
        ) : (
          <View style={styles.placeholder}>
            <CameraIcon width={32} height={32} fill={themeColors.muted} />
            <Text style={styles.placeholderText}>Add Photo</Text>
          </View>
        )}
      </TouchableOpacity>

      <ImagePickerModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onPick={(value) => {
          onChangeAvatar(value.type === "photo" ? value.uri : `default:${value.key}`);
          setModalVisible(false);
        }}
      />
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    width: 100,
    height: 100,
  },
  touchable: {
    flex: 1,
  },
  avatar: {
    width: "100%",
    height: "100%",
    borderRadius: 12,
    borderWidth: 2,
    borderColor: themeColors.primary,
  },
  placeholder: {
    flex: 1,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: themeColors.muted,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: themeColors.background,
  },
  placeholderText: {
    marginTop: 6,
    fontSize: 12,
    color: themeColors.muted,
  },
});
