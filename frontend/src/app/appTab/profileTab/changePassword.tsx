import { useState } from "react";
import { Alert, ScrollView } from "react-native";
import Screen from "@/components/common/Screen";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import { PasswordInput } from "@/components/authTab/AuthInput";
import { useTheme } from "@/theme/themeContext";
import { changePassword } from "@/services/user";
import { useReviewActor } from "@/services/reviewStore";

export default function ChangePasswordScreen() {
  const actor = useReviewActor();
  return actor ? <ChangePassword key={actor} /> : null;
}

function ChangePassword() {
  const { tokens } = useTheme();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    if (password.length < 8 || password !== confirm) { Alert.alert("Check your password", "Use at least 8 characters and enter it the same way twice."); return; }
    setBusy(true);
    try { await changePassword(password); setPassword(""); setConfirm(""); Alert.alert("Password changed"); }
    catch { Alert.alert("Could not change password", "Check your connection or sign in again before trying again."); }
    finally { setBusy(false); }
  };
  return <Screen edges={["left", "right", "bottom"]}><ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: tokens.spacing.lg }}>
    <PasswordInput name="New password" value={password} onChangeText={setPassword} autoComplete="new-password" placeholder="At least 8 characters" editable={!busy} />
    <PasswordInput name="Confirm password" value={confirm} onChangeText={setConfirm} autoComplete="new-password" placeholder="Enter it again" editable={!busy} />
    <AccessiblePressable label={busy ? "Updating password…" : "Update password"} disabled={busy} onPress={save} />
  </ScrollView></Screen>;
}
