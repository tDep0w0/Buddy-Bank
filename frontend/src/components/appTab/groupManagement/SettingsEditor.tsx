import { Avatar } from "@/components/appTab/common/Avatar";
import { useThemedStyles } from "@/theme/themeContext";
import { useState } from "react";
import { useNavigation, usePreventRemove } from "@react-navigation/native";
import { Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import GroupNameInput from "@/components/appTab/GroupNameInput";
import { saveGroupSettings, type GroupManagement } from "@/services/groupManagement";
import { uploadAvatar } from "@/services/user";
import { reviewStore } from "@/services/reviewStore";
import { Action, confirmAction, createGroupStyles } from "./Controls";

export default function SettingsEditor({ group, actor, onClose, onSaved }: {
  group: GroupManagement; actor: string; onClose: () => void; onSaved: () => void;
}) {
  const styles = useThemedStyles(createGroupStyles);
  const [initial] = useState(() => ({ name: group.name, image: group.image_url }));
  const [name, setName] = useState(initial.name);
  const [image, setImage] = useState(initial.image);
  const [localUri, setLocalUri] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigation = useNavigation();
  const dirty = name !== initial.name || image !== initial.image || !!localUri;
  usePreventRemove(busy || dirty, ({ data }) => {
    if (!busy) confirmAction("Discard changes?", "Your unsaved group settings will be lost.", "Discard", () => navigation.dispatch(data.action));
  });

  const pickPhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (!result.canceled) {
        if ((result.assets[0].fileSize ?? 0) > 5 * 1024 * 1024) throw new Error("Choose a photo smaller than 5 MB.");
        setLocalUri(result.assets[0].uri);
        setError("");
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to open photos."); }
  };
  const save = async () => {
    if (!name.trim() || name.trim().length > 80) { setError("Enter a group name of 1–80 characters."); return; }
    setBusy(true);
    setError("");
    try {
      const url = localUri ? await uploadAvatar(actor, localUri) : image;
      if (localUri) { setImage(url); setLocalUri(undefined); }
      await saveGroupSettings(actor, group.id, name.trim(), url);
      if (reviewStore.getActor() === actor) onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save settings."); }
    finally { setBusy(false); }
  };
  const preview = localUri ?? image;
  return <View style={styles.card}>
    <Text style={styles.title}>Group settings</Text>
    <GroupNameInput value={name} onChange={(value) => { if (!busy) setName(value); }} />
    {preview ? <Avatar uri={preview} size={64} radius={12} allowLocal={!!localUri} fallbackIcon="image-outline" /> : <Text style={styles.text}>No group image</Text>}
    <Text style={styles.text}>Group images are public. Do not use a receipt or sensitive photo.</Text>
    <View style={styles.row}>
      <Action label="Choose photo" disabled={busy} onPress={() => void pickPhoto()} />
      {preview ? <Action label="Remove photo" disabled={busy} onPress={() => { setLocalUri(undefined); setImage(null); }} /> : null}
    </View>
    {error ? <Text accessibilityRole="alert" style={styles.alert}>{error}</Text> : null}
    <View style={styles.row}>
      <Action label={busy ? "Saving…" : "Save settings"} disabled={!dirty || busy} onPress={() => void save()} />
      <Action label="Cancel" disabled={busy} onPress={() => dirty ? confirmAction("Discard changes?", "Nothing will be saved to the group.", "Discard", onClose) : onClose()} />
    </View>
  </View>;
}
