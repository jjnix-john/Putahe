import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { THEME } from "@/constants/theme";

interface EditPostModalProps {
  visible: boolean;
  title: string;
  body: string;
  tag: string;
  saving: boolean;
  onChangeTitle: (value: string) => void;
  onChangeBody: (value: string) => void;
  onChangeTag: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
}

export function EditPostModal({
  visible,
  title,
  body,
  tag,
  saving,
  onChangeTitle,
  onChangeBody,
  onChangeTag,
  onClose,
  onSave,
}: EditPostModalProps) {
  const canSave = !saving && title.trim().length > 0 && body.trim().length > 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.card}>
            <View style={styles.header}>
              <Text style={styles.title}>Edit Post</Text>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Close edit post dialog"
              >
                <Ionicons
                  name="close-circle"
                  size={24}
                  color={THEME.colors.textSecondary}
                />
              </Pressable>
            </View>

            <Text style={styles.inputLabel}>Headline</Text>
            <TextInput
              style={styles.input}
              value={title}
              onChangeText={onChangeTitle}
              placeholder="Post title"
              placeholderTextColor={THEME.colors.textSecondary}
              maxLength={120}
            />

            <Text style={styles.inputLabel}>Post Content</Text>
            <TextInput
              style={[styles.input, styles.textarea]}
              value={body}
              onChangeText={onChangeBody}
              placeholder="Share your culinary thoughts…"
              placeholderTextColor={THEME.colors.textSecondary}
              multiline
              maxLength={2000}
            />

            <Text style={styles.inputLabel}>Recipe Tag (optional)</Text>
            <TextInput
              style={styles.input}
              value={tag}
              onChangeText={onChangeTag}
              placeholder="e.g. Adobo, Sinigang, Pasta"
              placeholderTextColor={THEME.colors.textSecondary}
              maxLength={60}
            />

            <View style={styles.footer}>
              <Pressable
                onPress={onClose}
                style={styles.cancelBtn}
                accessibilityRole="button"
                accessibilityLabel="Cancel editing post"
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={onSave}
                disabled={!canSave}
                style={[styles.saveBtn, !canSave && styles.saveBtnDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Save post changes"
              >
                {saving ? (
                  <ActivityIndicator
                    size="small"
                    color={THEME.colors.brandTextOnBrand}
                  />
                ) : (
                  <Text
                    style={[
                      styles.saveText,
                      !canSave && styles.saveTextDisabled,
                    ]}
                  >
                    Save Changes
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(35, 38, 30, 0.55)",
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    ...THEME.shadow.card,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: THEME.colors.textPrimary,
    marginBottom: 5,
    marginTop: 6,
  },
  input: {
    backgroundColor: THEME.colors.surfaceSoft,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: THEME.colors.textPrimary,
  },
  textarea: {
    minHeight: 110,
    textAlignVertical: "top",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 18,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: THEME.radii.pill,
    backgroundColor: "#F2F5EF",
  },
  cancelText: {
    fontSize: 13,
    fontWeight: "700",
    color: THEME.colors.textMuted,
  },
  saveBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: THEME.radii.pill,
    backgroundColor: THEME.colors.brand,
    minWidth: 118,
    alignItems: "center",
  },
  saveBtnDisabled: {
    backgroundColor: THEME.colors.border,
  },
  saveText: {
    fontSize: 13,
    fontWeight: "800",
    color: THEME.colors.brandTextOnBrand,
  },
  saveTextDisabled: {
    color: THEME.colors.textSecondary,
  },
});
