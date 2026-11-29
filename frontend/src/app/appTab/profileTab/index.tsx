import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Modal,
  TextInput,
} from "react-native";
import { router, useNavigation } from "expo-router";
import { Colors } from "../../../constants/colors";
import { AvatarValue } from "@/types/avatar";
import AvatarPicker from "@/components/appTab/AvatarPhotoPicker";
import ProfileInfoTF from "@/components/appTab/ProfileInfo";
import ActionButton from "@/components/appTab/Button";
import CustomizeModal from "@/components/appTab/Modal";

import Person from "../../../../assets/images/person.svg";
import UserNameIcon from "../../../../assets/images/@mail.svg";
import MailIcon from "../../../../assets/images/mail.svg";
import LockIcon from "../../../../assets/images/lock.svg";
import LogOutIcon from "../../../../assets/images/logout.svg";

import { supabase } from "@/services/supabase";
import { Database } from "@/types/database";
import { signOut } from '@/services/auth';
import {
  ensureUserProfile,
  getUserProfile,
  updateUserProfile,
  uploadAvatar,
  changePassword,
  UserProfile,
} from "@/services/user";

type UserUpdate = Database["public"]["Tables"]["user"]["Update"];

export default function ProfileTab() {
  const navigation = useNavigation();

  const [uid, setUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form states
  const [isEditing, setIsEditing] = useState(false);
  const [avatar, setAvatar] = useState<AvatarValue | null>(null);
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");

  // Backend state snapshot to compare change
  const [serverProfile, setServerProfile] = useState<UserProfile | null>(null);
  const [profileMissing, setProfileMissing] = useState(false);

  const [logoutVisible, setLogoutVisible] = useState(false);

  // Change password modal
  const [pwdModalVisible, setPwdModalVisible] = useState(false);
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [changingPwd, setChangingPwd] = useState(false);

  // Helpers: map image_url <-> AvatarValue
  const avatarFromImageUrl = useCallback((imageUrl: string | null): AvatarValue | null => {
    if (!imageUrl) return null;
    if (/^default:/.test(imageUrl)) {
      const key = imageUrl.replace(/^default:/, "");
      return { type: "default", key } as AvatarValue;
    }
    // coi là ảnh thật (public URL)
    return { type: "photo", uri: imageUrl } as AvatarValue;
  }, []);

  const avatarToImageStrategy = useCallback((a: AvatarValue | null) => {
    if (!a) return { needsUpload: false, imageUrl: null as string | null };
    if (a.type === "default") {
      return { needsUpload: false, imageUrl: `default:${a.key}` };
    }
    if (a.type === "photo") {
      const isRemote = /^https?:\/\//i.test(a.uri);
      return { needsUpload: !isRemote, imageUrl: a.uri };
    }
    return { needsUpload: false, imageUrl: null };
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error) throw error;
        const id = data.user?.id ?? null;
        if (!mounted) return;
        if (!id) {
          router.replace("/authTab/login");
          return;
        }
        setUid(id);

        const applyProfile = (p: UserProfile) => {
          setServerProfile(p);
          setProfileMissing(!p.exists);
          setEmail(p.email || "");
          setName(p.realname || "");
          setUsername(p.username || "");
          setAvatar(avatarFromImageUrl(p.image_url));
        };

        let profile = await getUserProfile(id);
        if (!mounted) return;

        // Legacy accounts may have an auth user but no public.user row.
        if (!profile.exists) {
          try {
            await ensureUserProfile();
            profile = await getUserProfile(id);
          } catch {
            // Keep the notice; Save will retry the bootstrap.
          }
        }
        if (!mounted) return;
        applyProfile(profile);
      } catch (e: any) {
        Alert.alert("Error", e?.message ?? "Failed to load profile");
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [avatarFromImageUrl]);

  const handleSave = useCallback(async () => {
    if (!uid || !serverProfile || saving) return;
    const nameTrim = name.trim();
    const usernameTrim = username.trim().toLowerCase();
    if (nameTrim.length < 1 || nameTrim.length > 80) {
      Alert.alert("Invalid name", "Name must contain between 1 and 80 characters.");
      return;
    }
    if (!/^[a-z0-9_]{3,24}$/.test(usernameTrim)) {
      Alert.alert("Invalid username", "Use 3–24 lowercase letters, numbers or underscores.");
      return;
    }
    try {
      setSaving(true);

      const payload: Partial<UserUpdate> = {};

      if (nameTrim !== (serverProfile.realname ?? "")) {
        payload.realname = nameTrim;
      }

      if (usernameTrim !== (serverProfile.username ?? "")) {
        payload.username = usernameTrim;
      }

      // Avatar
      const strategy = avatarToImageStrategy(avatar);
      let imageUrlToSave: string | null | undefined = undefined;

      if (strategy.needsUpload && strategy.imageUrl && uid) {
        const publicUrl = await uploadAvatar(uid, strategy.imageUrl);
        imageUrlToSave = publicUrl;
      } else if (strategy.imageUrl !== serverProfile.image_url) {
        imageUrlToSave = strategy.imageUrl;
      }

      if (typeof imageUrlToSave !== "undefined") {
        payload.image_url = imageUrlToSave; // <string | null>
      }

      if (Object.keys(payload).length > 0 || profileMissing) {
        await updateUserProfile(uid, payload);
      }

      const refreshed = await getUserProfile(uid);
      setServerProfile(refreshed);
      setProfileMissing(!refreshed.exists);
      setEmail(refreshed.email);
      setName(refreshed.realname ?? "");
      setUsername(refreshed.username ?? "");
      setAvatar(avatarFromImageUrl(refreshed.image_url));
      setIsEditing(false);
      Alert.alert("Success", "Profile updated.");
    } catch (e: any) {
      Alert.alert("Update failed", e?.message ?? "Could not update profile.");
    } finally {
      setSaving(false);
    }
  }, [uid, serverProfile, saving, name, username, avatar, profileMissing, avatarFromImageUrl, avatarToImageStrategy]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity onPress={isEditing ? handleSave : () => setIsEditing(true)}>
          <Text style={styles.headerButton}>{isEditing ? (saving ? "Saving..." : "Save") : "Edit"}</Text>
        </TouchableOpacity>
      ),
      headerBackTitleVisible: false,
      headerTintColor: Colors.primary,
    });
  }, [navigation, isEditing, saving, handleSave]);

  const doSignOut = async () => {
    try {
      await signOut?.();
      router.replace("/authTab/login");
    } catch (e: any) {
      Alert.alert("Logout failed", e?.message ?? "Unknown error");
    } finally {
      setLogoutVisible(false);
    }
  };

  const canEdit = useMemo(() => !loading && !!uid, [loading, uid]);

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: "center" }]}>
        <ActivityIndicator color={Colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Avatar */}
      <AvatarPicker avatar={avatar} onChangeAvatar={(a) => setAvatar(a)} />

      {profileMissing ? (
        <Text style={styles.missingNotice}>
          Your profile is not set up yet. Choose an available username under Edit and save your profile.
        </Text>
      ) : null}

      {/* Name */}
      <ProfileInfoTF
        title="Name"
        value={name}
        editable={isEditing && canEdit}
        onChangeText={setName}
        symbol={<Person width={20} height={20} fill="white" />}
      />

      {/* Username */}
      <ProfileInfoTF
        title="Username"
        value={username}
        editable={isEditing && canEdit}
        onChangeText={setUsername}
        symbol={<UserNameIcon width={20} height={20} fill="white" />}
      />

      {/* Email (read-only) */}
      <ProfileInfoTF
        title="Email"
        value={email}
        editable={false}
        symbol={<MailIcon width={20} height={20} fill="white" />}
      />

      {/* Change password */}
      <ActionButton
        symbol={<LockIcon width={20} height={20} fill={Colors.background} />}
        type="change"
        onPress={() => setPwdModalVisible(true)}
      />

      {/* Logout */}
      <ActionButton
        symbol={<LogOutIcon width={20} height={20} fill={Colors.red} />}
        type="logout"
        onPress={() => setLogoutVisible(true)}
      />

      {/* Confirm logout */}
      <CustomizeModal
        visible={logoutVisible}
        title="Log out of your account?"
        text1="Log out"
        text2="Cancel"
        action1={doSignOut}
        action2={() => setLogoutVisible(false)}
      />

      {/* Change Password Modal */}
      <Modal
        visible={pwdModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPwdModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Change Password</Text>
            <TextInput
              placeholder="New password"
              placeholderTextColor={Colors.textGray}
              secureTextEntry
              style={styles.modalInput}
              value={newPwd}
              onChangeText={setNewPwd}
            />
            <TextInput
              placeholder="Confirm new password"
              placeholderTextColor={Colors.textGray}
              secureTextEntry
              style={styles.modalInput}
              value={confirmPwd}
              onChangeText={setConfirmPwd}
            />

            <View style={styles.modalFooter}>
              <TouchableOpacity onPress={() => setPwdModalVisible(false)}>
                <Text style={[styles.modalBtn, { color: Colors.textGray }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={async () => {
                  if (changingPwd) return;
                  if (!newPwd || newPwd.length < 8) {
                    Alert.alert("Invalid", "Password must be at least 8 characters.");
                    return;
                  }
                  if (newPwd !== confirmPwd) {
                    Alert.alert("Mismatch", "Passwords do not match.");
                    return;
                  }
                  try {
                    setChangingPwd(true);
                    await changePassword(newPwd);
                    Alert.alert("Success", "Password changed.");
                    setPwdModalVisible(false);
                    setNewPwd("");
                    setConfirmPwd("");
                  } catch (e: any) {
                    Alert.alert("Failed", e?.message ?? "Cannot change password.");
                  } finally {
                    setChangingPwd(false);
                  }
                }}
                disabled={changingPwd}
              >
                <Text style={[styles.modalBtn, { color: Colors.primary }]}>
                  {changingPwd ? "Changing..." : "Save"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// styles
const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    backgroundColor: Colors.background,
    paddingTop: 20,
  },
  headerButton: {
    color: Colors.primary,
    marginRight: 4,
    fontSize: 18,
    fontWeight: "600",
  },
  missingNotice: {
    color: "#ffcc80",
    fontSize: 13,
    textAlign: "center",
    marginHorizontal: 24,
    marginBottom: 8,
  },

  // modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
  },
  modalBox: {
    width: "85%",
    backgroundColor: Colors.surface,
    borderRadius: 20,
    padding: 16,
  },
  modalTitle: {
    color: "white",
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 12,
    textAlign: "center",
  },
  modalInput: {
    backgroundColor: "rgba(255,255,255,0.05)",
    color: "white",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginVertical: 6,
  },
  modalFooter: {
    marginTop: 12,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  modalBtn: {
    fontSize: 16,
    fontWeight: "600",
  },
});
