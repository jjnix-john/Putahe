import {
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { THEME } from "@/constants/theme";
import { getCompanionOption } from "@/lib/companions";
import { getFallbackAvatarId } from "@/lib/format";
import type { BlockedUser } from "@/types/index";

interface BlockedUsersModalProps {
  visible: boolean;
  blockedUsers: BlockedUser[];
  onUnblock: (blockedId: string) => void;
  onClose: () => void;
}

export function BlockedUsersModal({
  visible,
  blockedUsers,
  onUnblock,
  onClose,
}: BlockedUsersModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Blocked Chefs</Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close blocked chefs dialog"
            >
              <Ionicons
                name="close-circle"
                size={24}
                color={THEME.colors.textSecondary}
              />
            </Pressable>
          </View>

          <Text style={styles.subtitle}>
            Posts and comments from blocked chefs are hidden from your feed.
          </Text>

          {blockedUsers.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons
                name="shield-checkmark-outline"
                size={32}
                color={THEME.colors.brandMedium}
              />
              <Text style={styles.emptyText}>No blocked chefs</Text>
            </View>
          ) : (
            <FlatList
              data={blockedUsers}
              keyExtractor={(item) => item.blocked_id}
              style={styles.list}
              renderItem={({ item }) => {
                const opt = getCompanionOption(
                  item.avatar_url || getFallbackAvatarId(item.blocked_id)
                );
                const label =
                  item.display_name || `Chef ${item.blocked_id.slice(0, 6)}`;
                return (
                  <View style={styles.row}>
                    <View
                      style={[
                        styles.avatar,
                        {
                          borderColor: opt.accentColor,
                          backgroundColor: opt.badgeBg,
                        },
                      ]}
                    >
                      <Image
                        source={opt.image}
                        style={styles.avatarImg}
                        resizeMode="contain"
                      />
                    </View>
                    <Text style={styles.name} numberOfLines={1}>
                      {label}
                    </Text>
                    <Pressable
                      onPress={() => onUnblock(item.blocked_id)}
                      style={styles.unblockBtn}
                    >
                      <Text style={styles.unblockText}>Unblock</Text>
                    </Pressable>
                  </View>
                );
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(35, 38, 30, 0.55)",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: 24,
    padding: 20,
    maxHeight: "70%",
    borderWidth: 1,
    borderColor: THEME.colors.border,
    ...THEME.shadow.card,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12.5,
    color: THEME.colors.textSecondary,
    marginBottom: 14,
    lineHeight: 18,
  },
  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
    gap: 8,
  },
  emptyText: {
    fontSize: 13.5,
    fontWeight: "600",
    color: THEME.colors.textSecondary,
  },
  list: {
    maxHeight: 320,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.borderSubtle,
    gap: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 2,
    overflow: "hidden",
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 14,
  },
  name: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
    color: THEME.colors.textPrimary,
  },
  unblockBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: THEME.radii.pill,
    backgroundColor: THEME.colors.brandSoftBg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  unblockText: {
    fontSize: 12,
    fontWeight: "700",
    color: THEME.colors.brand,
  },
});
