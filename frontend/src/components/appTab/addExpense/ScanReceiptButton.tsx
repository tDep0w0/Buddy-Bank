import React, { useState } from "react";
import { isSupportedReceiptType, prepareReceiptImage } from "@/services/receiptImage";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "@/constants/colors";
import ImagePickerModal from "../PhotoPickerModal";

interface ScanReceiptButtonProps {
  onChangeReceipt: (localUri: string, preparedUri: string) => void;
  onAttachWithoutAi?: (localUri: string) => void;
  loading?: boolean;
  disabled?: boolean;
  replacing?: boolean;
}

export default function ScanReceiptButton({
  onChangeReceipt,
  loading = false,
  disabled = false,
  replacing = false,
  onAttachWithoutAi,
}: ScanReceiptButtonProps) {
  const [modalVisible, setModalVisible] = useState(false);
  const blocked = loading || disabled;
  const buttonLabel = loading ? "Analyzing…" : replacing ? "Scan Another Photo" : "Scan Receipt";

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        disabled={blocked}
        onPress={() => setModalVisible(true)}
        style={({ pressed }) => [
          styles.btn,
          blocked && styles.btnDisabled,
          pressed && !blocked && { opacity: 0.9 },
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={Colors.background} />
        ) : (
          <Ionicons
            name="scan-outline"
            size={20}
            color={Colors.background}
          />
        )}
        <Text style={styles.text}>{buttonLabel}</Text>
      </Pressable>

      {onAttachWithoutAi ? <Pressable accessibilityRole="button" disabled={blocked} onPress={async () => {
        try {
          const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, quality: 0.8 });
          if (!result.canceled && result.assets?.[0]) {
            const prepared = await prepareReceiptImage(result.assets[0].uri);
            if (result.assets[0].mimeType && !isSupportedReceiptType(result.assets[0].mimeType)) throw new Error("Use a JPEG, PNG, WebP, HEIC or HEIF receipt.");
            onAttachWithoutAi(prepared.uri);
          }
        } catch (error) { Alert.alert("Receipt image", error instanceof Error ? error.message : "Unable to prepare this image."); }
      }}><Text style={styles.text}>Attach receipt (no AI)</Text></Pressable> : null}

      <ImagePickerModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onPick={(avatar) => {
          setModalVisible(false);
          if (avatar.type !== "photo") return;
          void (async () => {
            try {
              const prepared = await prepareReceiptImage(avatar.uri);
              onChangeReceipt(avatar.uri, prepared.uri);
            } catch (error) {
              Alert.alert("Receipt image", error instanceof Error ? error.message : "Unable to prepare this image.");
            }
          })();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  btn: {
    backgroundColor: Colors.primary,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  btnDisabled: {
    opacity: 0.7,
  },
  text: {
    color: Colors.background,
    fontWeight: "600",
    fontSize: 20,
    marginLeft: 4,
  },
});
