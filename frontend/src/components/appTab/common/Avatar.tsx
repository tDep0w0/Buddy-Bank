import React, { useState } from "react";
import { Image, Text, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/theme/themeContext";
import { avatarInitials, resolveAvatarSource } from "../../../services/avatarSource";
import { DEFAULT_AVATARS } from "../../../../assets/images/Generic_Profile_Avatar";

type Props = {
  uri?: string | null;
  name?: string;
  size?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  allowLocal?: boolean;
  fallbackImage?: ImageSourcePropType;
  fallbackIcon?: keyof typeof Ionicons.glyphMap;
};

function UriImage({ uri, fallback }: { uri: string; fallback: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  return failed ? fallback : <Image style={{ width: "100%", height: "100%" }} source={{ uri }} onError={() => setFailed(true)} />;
}

/** Decorative identity image; the surrounding row supplies its spoken name. */
export function Avatar({ uri, name = "", size = 20, radius = size / 2, style, allowLocal, fallbackImage, fallbackIcon }: Props) {
  const { tokens: { colors } } = useTheme();
  const source = resolveAvatarSource(uri, allowLocal);
  const Bundled = source.kind === "bundled" ? DEFAULT_AVATARS[source.key] : undefined;
  const fallback = fallbackImage ? <Image source={fallbackImage} style={{ width: "100%", height: "100%" }} />
    : fallbackIcon ? <Ionicons name={fallbackIcon} color={colors.primary} size={size / 2} />
    : <Text style={{ color: colors.text, fontSize: Math.round(size * 0.36), fontWeight: "600" }} maxFontSizeMultiplier={1}>{avatarInitials(name)}</Text>;

  return <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
    style={[{ width: size, height: size, borderRadius: radius, backgroundColor: colors.secondary, alignItems: "center", justifyContent: "center", overflow: "hidden" }, style]}>
    {Bundled ? <Bundled width={size} height={size} /> : source.kind === "uri" ? <UriImage key={source.uri} uri={source.uri} fallback={fallback} /> : fallback}
  </View>;
}
