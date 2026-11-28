import React, { useState } from "react";
import {
  Pressable,
  Text,
  StyleSheet,
  View,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Colors } from "@/constants/colors";
import ImagePickerModal from "../PhotoPickerModal";

interface ScanReceiptButtonProps {
  onChangeReceipt: (localUri: string) => void;
  loading?: boolean;
  disabled?: boolean;
  replacing?: boolean;
}

export default function ScanReceiptButton({
  onChangeReceipt,
  loading = false,
  disabled = false,
  replacing = false,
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

      <ImagePickerModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onPick={(avatar) => {
          if (avatar.type === "photo") {
            onChangeReceipt(avatar.uri);
          }
          setModalVisible(false);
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
