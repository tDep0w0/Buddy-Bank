import { useCallback, useRef, useState } from "react";
import { Stack, router, useFocusEffect } from "expo-router";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import AccessiblePressable from "@/components/common/AccessiblePressable";
import StateView from "@/components/common/StateView";
import Card from "@/components/common/Card";
import Screen from "@/components/common/Screen";
import { useTheme } from "@/theme/themeContext";
import { useViewState } from "@/hooks/useViewState";
import { useReviewActor } from "@/services/reviewStore";
import { ensureUserProfile, getUserProfile, type UserProfile } from "@/services/user";
import { DEFAULT_AVATARS } from "../../../../assets/images/Generic_Profile_Avatar";

export default function ProfileTab() {
  const actor = useReviewActor();
  return actor ? <Profile key={actor} actor={actor} /> : null;
}

function Profile({ actor }: { actor: string }) {
  const { tokens: { colors: c, spacing, font } } = useTheme();
  const [profile, setProfile] = useState<UserProfile>();
  const retry = useRef<() => void>(() => {});
  const { state, begin, succeed, fail } = useViewState();
  useFocusEffect(useCallback(() => {
    let current = true;
    let generation = 0;
    const load = async () => {
      const request = ++generation;
      const isCurrent = () => current && request === generation;
      begin(true);
      try {
        let result = await getUserProfile(actor);
        if (!isCurrent()) return;
        if (!result.exists) {
          await ensureUserProfile(actor);
          result = await getUserProfile(actor);
        }
        if (isCurrent()) { setProfile(result); succeed(true); }
      } catch { if (isCurrent()) fail("Profile unavailable. Try again."); }
    };
    retry.current = () => void load();
    retry.current();
    return () => { current = false; };
  }, [actor, begin, succeed, fail]));
  const url = profile?.image_url;
  const Avatar = url?.startsWith("default:") ? DEFAULT_AVATARS[url.slice(8) as keyof typeof DEFAULT_AVATARS] : undefined;
  const image = url && /^https?:/i.test(url) ? { uri: url } : undefined;
  return <Screen>
    <Stack.Screen options={{ headerRight: () => <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push("/appTab/profileTab/settings")} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Ionicons name="settings-outline" size={23} color={c.primary} /></Pressable> }} />
    <ScrollView contentContainerStyle={{ padding: spacing.lg }}>
      <StateView state={state} onRetry={() => retry.current()}>
        {profile ? <>
          <View style={{ alignItems: "center", marginBottom: spacing.lg, gap: spacing.sm }}>
            {Avatar ? <Avatar width={72} height={72} /> : image ? <Image source={image} style={{ width: 72, height: 72, borderRadius: 36 }} /> : <Ionicons name="person-circle-outline" size={72} color={c.muted} />}
            <Text style={{ color: c.text, fontSize: font.screen, fontWeight: "600", textAlign: "center" }}>{profile.realname || "Your profile"}</Text>
          </View>
          <Card>
            <Text style={{ color: c.muted }}>Username</Text><Text style={{ color: c.text, fontSize: font.body }}>{profile.username || "Not set"}</Text>
            <Text style={{ color: c.muted, marginTop: spacing.sm }}>Email</Text><Text style={{ color: c.text, fontSize: font.body }}>{profile.email}</Text>
          </Card>
          <AccessiblePressable label="Edit profile" variant="secondary" onPress={() => router.push("/appTab/profileTab/editProfile")} />
        </> : null}
      </StateView>
    </ScrollView>
  </Screen>;
}
