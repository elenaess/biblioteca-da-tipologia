import React from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput } from "./Typography";
import { palette, typography } from "./theme";
import {Profile} from "./PsiuStyles";
import AppIcon from "./AppIcon";
import type { User } from "@supabase/supabase-js";
import {
  canManage,
  type LanguageOption,
  type Locale,
  type Role,
  type TranslationKey,
  type TranslationParams,
} from "../../../packages/domain/src";
import GoogleMark from "./GoogleMark";
import LocaleFlag from "./i18n/LocaleFlag";
import { MotionPressable as Pressable } from "./Motion";
import { useCommunityCopy } from "./community/copy";
import type { PublicProfile } from "./community/api";

type Translate = (key: TranslationKey, params?: TranslationParams) => string;

type Props = {
  user: User | null;
  role: Role | null;
  displayName: string;
  profileName: string;
  avatarUrl: string | null;
  uploadingPhoto: boolean;
  locale: Locale;
  options: LanguageOption[];
  t: Translate;
  setLocale: (locale: Locale) => void;
  onProfileNameChange: (value: string) => void;
  onChangePhoto: () => void;
  onSaveProfile: () => void | Promise<void>;
  onLogin: () => void;
  onDiscordLogin: () => void;
  onOpenWeb: (route: string) => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
  publicProfile: PublicProfile|null;
  onOpenPublicProfile: ()=>void;
};

export default function AccountPane({
  user,
  role,
  displayName,
  profileName,
  avatarUrl,
  uploadingPhoto,
  locale,
  options,
  t,
  setLocale,
  onProfileNameChange,
  onChangePhoto,
  onSaveProfile,
  onLogin,
  onDiscordLogin,
  onOpenWeb,
  onOpenAdmin,
  onLogout,
  publicProfile,
  onOpenPublicProfile,
}: Props) {
  const c=useCommunityCopy();
  const roleLabel =
    role === "owner"
      ? t("account.owner")
      : role === "admin"
        ? t("account.admin")
        : t("account.member");

  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">

      <View style={[Profile.profileCard,{backgroundColor:user?"#684837":palette.surface}]}>
        {user ? (
          <>
            <View style={s.avatarWrap}>
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={s.avatar} />
              ) : (
                <View style={[s.avatar, s.avatarFallback]}>
                  <AppIcon name="person-outline" size={44} color="#697050" />
                </View>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("account.changePhoto")}
                disabled={uploadingPhoto}
                onPress={onChangePhoto}
                style={[s.photoEdit,Profile.avatarEditInner,{flex:0}]}
              >
                {uploadingPhoto ? (
                  <ActivityIndicator size="small" color="#fff8ed" />
                ) : (
                  <AppIcon name="pencil" size={16} color="#fff8ed" />
                )}
              </Pressable>
            </View>

            <Text style={Profile.name}>{displayName || t("common.reader")}</Text>
            <Text style={[s.roleBadge,{marginTop:6,backgroundColor:"#ffffff20",color:"#fffaf3",fontSize:10}]}>{roleLabel}</Text>
            <Text style={[Profile.handle,{marginBottom:17}]}>{user.email}</Text>

            <View style={[s.nameEditor,{marginBottom:0,borderWidth:0,borderRadius:13,minHeight:44}]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("account.saveName")}
                onPress={() => void onSaveProfile()}
                style={s.confirmName}
              >
                <AppIcon name="checkmark" size={20} color="#fff8ed" />
              </Pressable>
              <TextInput
                accessibilityLabel={t("account.displayName")}
                value={profileName}
                onChangeText={onProfileNameChange}
                onSubmitEditing={() => void onSaveProfile()}
                returnKeyType="done"
                maxLength={80}
                style={s.nameInput}
                placeholder={t("account.displayName")}
                placeholderTextColor="#9b8e7f"
                selectionColor="#bd967c"
                cursorColor="#914732"
              />
            </View>

          </>
        ) : (
          <>
            <View style={[s.avatar, s.avatarFallback]}>
              <AppIcon name="person-outline" size={44} color="#697050" />
            </View>
            <Text style={s.name}>{t("account.welcome")}</Text>
            <Text style={s.email}>{t("account.guestDescription")}</Text>
            <Pressable style={s.googleButton} onPress={onLogin}>
              <GoogleMark />
              <Text style={s.googleText}>{t("account.continueGoogle")}</Text>
            </Pressable>
            <Pressable style={[s.googleButton,{marginTop:10}]} onPress={onDiscordLogin}>
              <AppIcon name="discord" color="#5865F2" size={21}/>
              <Text style={s.googleText}>{locale==="pt"?"Continuar com Discord":locale==="es"?"Continuar con Discord":"Continue with Discord"}</Text>
            </Pressable>
            <View style={{flexDirection:"row",flexWrap:"wrap",justifyContent:"center",gap:14,marginTop:16}}>
              <Pressable onPress={() => onOpenWeb("termos")}><Text style={s.legal}>{locale==="pt"?"Termos de serviço":locale==="es"?"Términos":"Terms of service"}</Text></Pressable>
              <Pressable onPress={() => onOpenWeb("privacidade")}><Text style={s.legal}>{locale==="pt"?"Política de privacidade":locale==="es"?"Privacidad":"Privacy policy"}</Text></Pressable>
            </View>
          </>
        )}
      </View>

      {user&&<View style={{gap:6,marginTop:12}}>
        {publicProfile&&<Pressable style={s.optionRow} accessibilityRole="button" onPress={onOpenPublicProfile}>
          <View style={Profile.rowIcon}><AppIcon name="person-outline" size={20} color={palette.accent}/></View>
          <View style={{flex:1,marginLeft:11}}><Text style={[Profile.rowLabel,{flex:0,marginLeft:0}]}>{c("publicProfile")}</Text><Text style={s.publicHandle}>@{publicProfile.username}</Text></View>
          <AppIcon name="arrow-forward" size={17} color={palette.muted}/>
        </Pressable>}
        {canManage(role)&&<Pressable style={s.optionRow} onPress={onOpenAdmin}>
          <View style={Profile.rowIcon}><AppIcon name="shield-checkmark-outline" size={20} color={palette.accent}/></View>
          <Text style={Profile.rowLabel}>{t("account.openAdmin")}</Text>
          <AppIcon name="arrow-forward" size={17} color={palette.muted}/>
        </Pressable>}
      </View>}
      <View style={[s.languageCard,{borderWidth:0,borderRadius:18}]}>
        <Text style={s.languageTitle}>{t("account.language")}</Text>
        <Text style={s.languageHint}>{t("account.languageHint")}</Text>
        <View style={s.languageOptions}>
          {options.map((option) => (
            <Pressable
              key={option.locale}
              accessibilityRole="button"
              accessibilityState={{ selected: locale === option.locale }}
              onPress={() => setLocale(option.locale)}
              style={s.languageOption}
            >
              <View style={[s.flagCircle, locale === option.locale && s.flagCircleActive]}>
                <LocaleFlag locale={option.locale} size={48} />
              </View>
              <Text style={[s.languageLabel, locale === option.locale && s.languageLabelActive]}>
                {option.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {user&&<Pressable style={[s.optionRow,{marginTop:12}]} onPress={onLogout}>
        <View style={[Profile.rowIcon,{backgroundColor:"#f7e5df"}]}><AppIcon name="log-out-outline" size={19} color={palette.accent}/></View>
        <Text style={[Profile.rowLabel,{color:palette.accent}]}>{t("account.logout")}</Text>
      </Pressable>}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  legal:{fontSize:12,color:"#766b60",textDecorationLine:"underline"},
  optionRow:{...Profile.rowInner,flex:0,minHeight:60,overflow:"hidden"},
  content: { padding: 14, paddingTop: 0, paddingBottom: 28 },
  eyebrow: { fontSize: 10, color: "#914732", letterSpacing: 2, fontWeight: "700", marginBottom: 12 },
  heading: { fontSize: 32, fontWeight:"700", letterSpacing: -0.5, lineHeight: 38, color: "#352c25", marginBottom: 22 },
  profileCard: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 16,
  },
  avatarWrap: { width: 84, height: 84, marginBottom: 0 },
  avatar: { width: 84, height: 84, borderRadius: 42 },
  avatarFallback: { backgroundColor: "#eee4d4", alignItems: "center", justifyContent: "center" },
  photoEdit: {
    position: "absolute",
    right: -2,
    bottom: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#914732",
    borderWidth: 3,
    borderColor: "#fffaf3",
    alignItems: "center",
    justifyContent: "center",
  },
  name: { ...typography.title, color: palette.ink, marginBottom: 6, textAlign:"center" },
  roleBadge: {
    backgroundColor: "#e6dccb",
    color: "#67543c",
    fontSize: 12,
    borderRadius: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginBottom: 8,
  },
  email: { color: "#766b60", fontSize: 14, lineHeight: 21, textAlign: "center", marginBottom: 20 },
  nameEditor: {
    width: "100%",
    minHeight: 48,
    borderWidth: 1,
    borderColor: "#d3c5b2",
    borderRadius: 8,
    backgroundColor: "#fffdf9",
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
    marginBottom: 12,
  },
  confirmName: {
    width: 50,
    alignSelf: "stretch",
    backgroundColor: "#665340",
    alignItems: "center",
    justifyContent: "center",
  },
  nameInput: { flex: 1, paddingHorizontal: 14, fontSize: 16, color: "#352c25" },
  publicProfile:{width:"100%",flexDirection:"row",alignItems:"center",gap:12,borderWidth:1,borderColor:"#d9ccba",borderRadius:8,paddingHorizontal:13,paddingVertical:11,marginBottom:14},
  publicProfileLabel:{color:"#914732",fontWeight:"700",fontSize:15},
  publicHandle:{color:"#766b60",fontSize:13,marginTop:2},
  adminButton: {
    width: "100%",
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    backgroundColor: "#a94b34",
    borderRadius: 8,
    marginBottom: 8,
  },
  adminText: { color: "#fff8ed", fontSize: 15, fontWeight: "700" },
  logoutButton: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  logoutText: { color: "#914732", fontSize: 15 },
  googleButton: {
    width: "100%",
    backgroundColor: "#fff",
    borderColor: "#c9bba8",
    borderWidth: 1,
    borderRadius: 7,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 14,
  },
  googleText: { color: "#1f1f1f", fontSize: 14, fontWeight: "500" },
  languageCard: {
    marginTop: 12,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: 12,
    padding: 20,
  },
  languageTitle: { ...typography.section, color: palette.ink, textAlign: "center", marginBottom: 5 },
  languageHint: { color: "#766b60", fontSize: 13, textAlign: "center", lineHeight: 19, marginBottom: 18 },
  languageOptions: { flexDirection: "row", justifyContent: "center", alignItems: "flex-start", width:"100%" },
  languageOption: { alignItems: "center", gap: 7, minWidth: 0, flex: 1 },
  flagCircle: { alignItems:"center", justifyContent:"center", width: 52, height: 52, borderRadius: 26, overflow: "hidden", borderWidth: 1, borderColor: "#cabda9" },
  flagCircleActive: { borderWidth: 2, borderColor: "#914732" },
  languageLabel: { fontSize: 12, color: "#766b60", textAlign: "center" },
  languageLabelActive: { color: "#914732", fontWeight: "700" },
});

