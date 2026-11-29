import type { ThemeColors } from "@/theme/tokens";
import { useTheme, useThemedStyles } from "@/theme/themeContext";
import React from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ScrollView,
  Image,
  StyleSheet,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

export type SelectableFriend = {
  id: string;
  name: string;
  image_url?: string | null;
};

type Props = {
  friends: SelectableFriend[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  loading?: boolean;
};

const getFirstName = (name: string) => name.split(" ")[0];

const FriendsSelector = ({
  friends,
  selectedIds,
  onToggle,
  loading,
}: Props) => {
  const { tokens: { colors: themeColors } } = useTheme();
  const styles = useThemedStyles(createStyles);
  const selectedFriends = friends.filter((f) => selectedIds.includes(f.id));

  const renderSelected = () => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[
        styles.selectedContainer,
        { height: selectedFriends.length > 0 ? 135 : 0 },
        { paddingTop: selectedFriends.length > 0 ? 5 : 0 },
      ]}
    >
      {selectedFriends.map((friend) => (
        <View key={friend.id} style={styles.selectedItem}>
          <View style={styles.avatarWrapper}>
            <Image
              source={
                friend.image_url
                  ? { uri: friend.image_url }
                  : require("../../../assets/images/default_ava.jpg")
              }
              style={styles.avatarSmall}
            />
            <TouchableOpacity
              style={styles.removeIcon}
              onPress={() => onToggle(friend.id)}
            >
              <Ionicons name="close-circle" size={18} color={themeColors.danger} />
            </TouchableOpacity>
          </View>
          <Text style={styles.nameSmall}>{getFirstName(friend.name)}</Text>
        </View>
      ))}
    </ScrollView>
  );

  const renderFriend = ({ item }: { item: SelectableFriend }) => {
    const isSelected = selectedIds.includes(item.id);
    return (
      <TouchableOpacity
        style={[styles.friendItem, isSelected && styles.friendItemSelected]}
        onPress={() => onToggle(item.id)}
      >
        <Image
          source={
            item.image_url
              ? { uri: item.image_url }
              : require("../../../assets/images/default_ava.jpg")
          }
          style={styles.avatar}
        />
        <Text style={styles.name}>{item.name}</Text>
        <View
          style={[
            styles.circle,
            {
              backgroundColor: isSelected ? themeColors.primary : themeColors.background,
              borderColor: isSelected ? themeColors.primary : themeColors.muted,
            },
          ]}
        >
          {isSelected && (
            <Ionicons name="checkmark" size={25} color={themeColors.onPrimary} />
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {renderSelected()}
      <FlatList
        data={friends}
        keyExtractor={(item) => item.id}
        renderItem={renderFriend}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {loading ? "Loading friends..." : "You have no friends to add yet."}
          </Text>
        }
      />
    </View>
  );
};

export default FriendsSelector;

const createStyles = (themeColors: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    width: "93%",
    alignSelf: "center",
  },
  selectedContainer: {
    flexDirection: "row",
    marginStart: 6,
  },
  selectedItem: {
    alignItems: "center",
    position: "relative",
    marginEnd: 30,
  },
  avatarWrapper: {
    position: "relative",
  },
  avatarSmall: {
    width: 70,
    height: 70,
    borderRadius: 40,
    borderWidth: 3,
    borderColor: themeColors.primary,
  },
  nameSmall: {
    fontSize: 16,
    marginTop: 4,
    color: themeColors.text,
    textAlign: "center",
  },
  removeIcon: {
    position: "absolute",
    top: -5,
    right: -5,
    backgroundColor: themeColors.secondary,
    borderRadius: 10,
  },
  friendItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    marginBottom: 10,
  },
  friendItemSelected: {
    backgroundColor: themeColors.secondary,
    borderColor: themeColors.border,
    borderRadius: 20,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginRight: 12,
    marginLeft: 12,
  },
  name: {
    flex: 1,
    fontSize: 18,
    color: themeColors.text,
    fontWeight: "500",
  },
  circle: {
    width: 30,
    height: 30,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: themeColors.muted,
    marginRight: 12,
  },
  empty: {
    color: themeColors.muted,
    textAlign: "center",
    paddingTop: 24,
  },
});
