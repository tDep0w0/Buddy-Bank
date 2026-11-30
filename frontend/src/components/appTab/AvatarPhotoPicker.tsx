import { Avatar } from "@/components/appTab/common/Avatar";
import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useState } from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import CameraIcon from "../../../assets/images/camera.svg";
import ImagePickerModal from "./PhotoPickerModal";
import { AvatarValue } from "@/types/avatar";

interface AvatarPickerProps {
  avatar: AvatarValue | null;
  onChangeAvatar: (avatar: AvatarValue) => void;
}

export default function AvatarPicker({
  avatar,
  onChangeAvatar,
}: AvatarPickerProps) {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const [modalVisible, setModalVisible] = useState(false);
  const uri = avatar?.type === "photo" ? avatar.uri : avatar ? `default:${avatar.key}` : undefined;

  return (
    <View style={styles.container}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={() => setModalVisible(true)}>
        <Avatar uri={uri} size={120} style={styles.avatar} allowLocal fallbackIcon="person-outline" />

        <View style={styles.cameraButton}>
          <CameraIcon width={22} height={22} fill={themeColors.onPrimary} />
        </View>
      </TouchableOpacity>

      <ImagePickerModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onPick={(newAvatar) => {
          onChangeAvatar(newAvatar);
          setModalVisible(false);
        }}
      />
    </View>
  );
}

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    position: "relative",
    width: 120,
    height: 120,
    marginBottom: 20,
    marginTop: 35,
  },
  avatar: {
    width: "100%",
    height: "100%",
    borderRadius: 60,
    borderWidth: 2,
    borderColor: themeColors.primary,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  placeholder: {
    width: "100%",
    height: "100%",
    borderRadius: 60,
    backgroundColor: themeColors.surface,
    borderWidth: 2,
    borderColor: themeColors.primary,
  },
  cameraButton: {
    position: "absolute",
    bottom: 0,
    right: 0,
    backgroundColor: themeColors.primary,
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 2,
    borderColor: themeColors.background,
  },
});
