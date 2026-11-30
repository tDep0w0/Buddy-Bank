import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { router, useNavigation } from "expo-router";
import { supabase } from "../../../services/supabase";
import { getUserProfile, updateUserProfile, uploadAvatar } from "../../../services/user";
import AvatarPicker from "../../../components/appTab/AvatarPhotoPicker";
import { AvatarValue } from "../../../types/avatar";
import { DefaultAvatarKey } from "../../../../assets/images/Generic_Profile_Avatar";

export default function EditProfileScreen() {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const navigation = useNavigation();
  const [uid, setUid] = useState<string>();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [avatar, setAvatar] = useState<AvatarValue | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error) throw error;
        const id = data.user?.id;
        if (!id) { router.replace("/authTab/login"); return; }
        const profile = await getUserProfile(id);
        if (!alive) return;
        setUid(id); setName(profile.realname ?? ""); setUsername(profile.username ?? "");
        const savedAvatar = profile.image_url?.startsWith("default:") ? profile.image_url.slice(8) : "";
        const defaultKeys: DefaultAvatarKey[] = ["panda", "cat", "cat2", "bird", "bird2", "bug", "bull", "cow", "crocodile", "octopus", "pig", "whale"];
        setAvatar(defaultKeys.includes(savedAvatar as DefaultAvatarKey) ? { type: "default", key: savedAvatar as DefaultAvatarKey } : profile.image_url && !profile.image_url.startsWith("default:") ? { type: "photo", uri: profile.image_url } : null);
      } catch (error) { Alert.alert("Profile unavailable", error instanceof Error ? error.message : "Please retry."); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, []);
  useEffect(() => { navigation.setOptions({ title: "Edit profile" }); }, [navigation]);
  const save = async () => {
    if (!uid || saving) return;
    const cleanName = name.trim(); const cleanUsername = username.trim().toLowerCase();
    if (!cleanName || cleanName.length > 80 || !/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      Alert.alert("Check your profile", "Name is required (up to 80 characters); username must be 3–24 letters, numbers or underscores."); return;
    }
    setSaving(true);
    try {
      let imageUrl: string | null = null;
      if (avatar?.type === "default") imageUrl = `default:${avatar.key}`;
      if (avatar?.type === "photo") imageUrl = /^https?:/i.test(avatar.uri) ? avatar.uri : await uploadAvatar(uid, avatar.uri);
      await updateUserProfile(uid, { realname: cleanName, username: cleanUsername, image_url: imageUrl });
      const refreshed = await getUserProfile(uid);
      setName(refreshed.realname ?? ""); setUsername(refreshed.username ?? "");
      Alert.alert("Saved", "Your profile has been updated.");
    } catch (error) { Alert.alert("Save failed", error instanceof Error ? error.message : "Please try again."); }
    finally { setSaving(false); }
  };
  if (loading) return <View style={styles.center}><ActivityIndicator color={themeColors.primary} /></View>;
  return <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={styles.container}>
    <AvatarPicker avatar={avatar} onChangeAvatar={setAvatar} />
    <Text style={styles.label}>Display name</Text><TextInput style={styles.input} accessibilityLabel="Display name" value={name} onChangeText={setName} maxLength={80} />
    <Text style={styles.label}>Username</Text><TextInput style={styles.input} accessibilityLabel="Username" value={username} onChangeText={setUsername} autoCapitalize="none" maxLength={24} />
    <TouchableOpacity style={styles.button} onPress={save} disabled={saving}><Text style={styles.buttonText}>{saving ? "Saving..." : "Save profile"}</Text></TouchableOpacity>
  </ScrollView>;
}
const createStyles = (themeColors: ThemeColors) => StyleSheet.create({ container: { padding: 22, alignItems: "center", backgroundColor: themeColors.background, flexGrow: 1 }, center: { flex: 1, justifyContent: "center", backgroundColor: themeColors.background }, label: { width: "100%", color: themeColors.text, marginBottom: 6 }, input: { width: "100%", color: themeColors.text, backgroundColor: themeColors.surface, padding: 14, borderRadius: 10, marginBottom: 14 }, button: { width: "100%", backgroundColor: themeColors.primary, borderRadius: 10, padding: 15, alignItems: "center", marginVertical: 7 }, buttonText: { color: themeColors.onPrimary, fontWeight: "700" }, secondary: { backgroundColor: themeColors.surface }, secondaryText: { color: themeColors.text, fontWeight: "600" }, danger: { backgroundColor: themeColors.background, borderColor: themeColors.danger, borderWidth: 1 }, dangerText: { color: themeColors.danger, fontWeight: "600" } });
