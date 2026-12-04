import { type ComponentRef, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/stores/AuthContext";
import { getCompanionOption } from "@/lib/companions";
import { formatChefName } from "@/lib/format";
import { createThread } from "@/lib/forum";
import { toSafeErrorMessage } from "@/lib/security";
import { SystemBackground } from "@/components/SystemBackground";

const QUICK_TAGS = [
  "Adobo",
  "Sinigang",
  "Filipino Dish",
  "Kitchen Tip",
  "Recipe Question",
  "Pasta",
  "Dessert",
];

export default function NewThreadScreen() {
  const { presetTag } = useLocalSearchParams<{ presetTag?: string }>();
  const { session, companion } = useAuth();
  const insets = useSafeAreaInsets();
  const bodyInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [recipeTag, setRecipeTag] = useState(
    typeof presetTag === "string" ? presetTag : ""
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const companionOpt = getCompanionOption(companion?.iconId);
  const displayName =
    companion?.name ||
    (session?.user.user_metadata?.display_name as string | undefined) ||
    session?.user.email?.split("@")[0] ||
    "Chef";

  const isValid = title.trim().length > 0 && body.trim().length > 0;

  async function handleSubmit() {
    if (!isValid) return;
    setError(null);
    setSubmitting(true);
    try {
      const post = await createThread(
        title,
        body,
        recipeTag.trim() || undefined
      );
      router.replace({
        pathname: "/forum/[id]",
        params: { id: post.id },
      });
    } catch (e: unknown) {
      setError(toSafeErrorMessage(e, "Failed to publish post."));
      setSubmitting(false);
    }
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: "Create Post",
          headerBackTitle: "Feed",
          headerShown: true,
          headerStyle: { backgroundColor: "#FFFFFF" },
          headerTintColor: "#504B3A",
          headerTitleStyle: { color: "#504B3A", fontWeight: "800" },
          headerShadowVisible: false,
          headerRight: () => (
            <Pressable
              onPress={handleSubmit}
              disabled={!isValid || submitting}
              style={[
                styles.headerPostBtn,
                (!isValid || submitting) && styles.headerPostBtnDisabled,
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text
                  style={[
                    styles.headerPostBtnText,
                    (!isValid || submitting) && styles.headerPostBtnTextDisabled,
                  ]}
                >
                  Post
                </Text>
              )}
            </Pressable>
          ),
        }}
      />

      <SystemBackground>
        <KeyboardAvoidingView
          style={styles.root}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 44 : 0}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(32, insets.bottom + 20) },
            ]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.card}>
          {/* Facebook-style Author Identity Row */}
          <View style={styles.authorRow}>
            <View
              style={[
                styles.avatarCircle,
                {
                  borderColor: companionOpt.accentColor,
                  backgroundColor: companionOpt.badgeBg,
                },
              ]}
            >
              <Image
                source={companionOpt.image}
                style={styles.avatarImg}
                resizeMode="contain"
              />
            </View>
            <View>
              <Text style={styles.authorName}>
                {formatChefName(displayName)}
              </Text>
              <View style={styles.privacyPill}>
                <Ionicons name="earth" size={11} color="#646F58" />
                <Text style={styles.privacyPillText}>Public · Community</Text>
              </View>
            </View>
          </View>

          {error && (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={17} color="#B91C1C" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* Headline Input */}
          <TextInput
            style={styles.titleInput}
            placeholder="Give your post a catchy headline…"
            placeholderTextColor="#5A6450"
            value={title}
            onChangeText={setTitle}
            maxLength={120}
            returnKeyType="next"
            onSubmitEditing={() => bodyInputRef.current?.focus()}
          />

          {/* Main Post Body */}
          <TextInput
            ref={bodyInputRef}
            style={styles.bodyInput}
            placeholder={`What's cooking, ${displayName}? Share a recipe tip, ask a question, or tell your kitchen story…`}
            placeholderTextColor="#7D8570"
            value={body}
            onChangeText={setBody}
            multiline
            maxLength={2000}
            textAlignVertical="top"
          />
          <Text style={styles.charCount}>{body.length}/2000</Text>

          <View style={styles.divider} />

          {/* Topic / Recipe Tag Section */}
          <Text style={styles.tagLabel}>Tag a Dish or Topic (optional)</Text>
          <View style={styles.tagInputRow}>
            <Ionicons name="pricetag-outline" size={16} color="#55903B" />
            <TextInput
              style={styles.tagInput}
              placeholder="e.g. Adobo, Sinigang, Pasta…"
              placeholderTextColor="#7D8570"
              value={recipeTag}
              onChangeText={setRecipeTag}
              maxLength={60}
              autoCapitalize="words"
            />
            {recipeTag.length > 0 && (
              <Pressable onPress={() => setRecipeTag("")} hitSlop={8}>
                <Ionicons name="close-circle" size={18} color="#7D8570" />
              </Pressable>
            )}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickTagsRow}
          >
            {QUICK_TAGS.map((tag) => {
              const selected = recipeTag.toLowerCase() === tag.toLowerCase();
              return (
                <Pressable
                  key={tag}
                  onPress={() => setRecipeTag(selected ? "" : tag)}
                  style={[
                    styles.quickTagChip,
                    selected && styles.quickTagChipSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.quickTagText,
                      selected && styles.quickTagTextSelected,
                    ]}
                  >
                    #{tag}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Community Moderation Notice */}
          <View style={styles.safetyCard}>
            <Ionicons
              name="shield-checkmark-outline"
              size={17}
              color="#646F58"
            />
            <Text style={styles.safetyText}>
              Posts are automatically screened for community safety. Keep
              discussions friendly, culinary-focused, and free of sensitive
              personal data.
            </Text>
          </View>

          {/* Prominent Post CTA */}
          <Pressable
            onPress={handleSubmit}
            disabled={!isValid || submitting}
            style={[
              styles.submitBtn,
              (!isValid || submitting) && styles.submitBtnDisabled,
            ]}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text
                style={[
                  styles.submitBtnText,
                  (!isValid || submitting) && styles.submitBtnTextDisabled,
                ]}
              >
                Publish to Community
              </Text>
            )}
          </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SystemBackground>
    </>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: "#DCE4D8",
  },
  headerPostBtn: {
    backgroundColor: "#55903B",
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 999,
    marginRight: 6,
  },
  headerPostBtnDisabled: {
    backgroundColor: "#C8DCBE",
  },
  headerPostBtnText: {
    fontSize: 13.5,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  headerPostBtnTextDisabled: {
    color: "#4F6347",
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    marginBottom: 16,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImg: {
    width: "100%",
    height: "100%",
    borderRadius: 20,
  },
  authorName: {
    fontSize: 15.5,
    fontWeight: "800",
    color: "#504B3A",
  },
  privacyPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "#F2F5EF",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 3,
    gap: 4,
  },
  privacyPillText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#646F58",
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    gap: 8,
  },
  errorText: {
    flex: 1,
    color: "#B91C1C",
    fontSize: 13,
  },
  titleInput: {
    fontSize: 18,
    fontWeight: "800",
    color: "#504B3A",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2EB",
    marginBottom: 10,
  },
  bodyInput: {
    fontSize: 15.5,
    color: "#504B3A",
    lineHeight: 23,
    minHeight: 150,
    paddingTop: 6,
  },
  charCount: {
    fontSize: 11.5,
    color: "#7D8570",
    textAlign: "right",
    marginTop: 4,
  },
  divider: {
    height: 1,
    backgroundColor: "#EDF1EA",
    marginVertical: 14,
  },
  tagLabel: {
    fontSize: 13,
    fontWeight: "800",
    color: "#504B3A",
    marginBottom: 8,
  },
  tagInputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F6F8F4",
    borderWidth: 1,
    borderColor: "#E0E6DC",
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  tagInput: {
    flex: 1,
    fontSize: 14,
    color: "#504B3A",
    fontWeight: "600",
  },
  quickTagsRow: {
    gap: 8,
    paddingVertical: 10,
  },
  quickTagChip: {
    backgroundColor: "#F3F6F1",
    borderWidth: 1,
    borderColor: "#DCE4D8",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  quickTagChipSelected: {
    backgroundColor: "#E4F4E1",
    borderColor: "#55903B",
  },
  quickTagText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#4F6347",
  },
  quickTagTextSelected: {
    color: "#55903B",
    fontWeight: "800",
  },
  safetyCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    backgroundColor: "#F6F8F4",
    borderWidth: 1,
    borderColor: "#DCE4D8",
    borderRadius: 14,
    padding: 12,
    marginTop: 8,
    marginBottom: 18,
    gap: 8,
  },
  safetyText: {
    flex: 1,
    fontSize: 12,
    color: "#646F58",
    lineHeight: 17,
  },
  submitBtn: {
    backgroundColor: "#55903B",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  submitBtnDisabled: {
    backgroundColor: "#C8DCBE",
  },
  submitBtnText: {
    fontSize: 15.5,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  submitBtnTextDisabled: {
    color: "#4F6347",
  },
});
