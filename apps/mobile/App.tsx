import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  BackHandler,
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import * as ImagePicker from "expo-image-picker";
import { decode } from "base64-arraybuffer";
import { WebView } from "react-native-webview";
import RenderHTML, { HTMLContentModel, HTMLElementModel } from "react-native-render-html";
import AppIcon from "./src/AppIcon";
import type { User } from "@supabase/supabase-js";
import { client, repository } from "./src/client";
import TabIcon from "./src/TabIcon";
import Comments from "./src/Comments";
import {
  TOPICS,
  SCHOOLS,
  canManage,
  driveUrl,
  prioritizeBooksByLocale,
  topicLabel,
  topicLabelLocalized,
  bookLanguageLabel,
  type Book,
  type Publication,
  type Role,
} from "../../packages/domain/src";
import seedBooks from "../../packages/domain/src/books.json";
import seedPublications from "../../packages/domain/src/publications.json";
import { projectConfig } from "../../packages/domain/src/project-config";
import { imageAssets } from "./src/image-assets";
import { ReaderRepository } from "../../packages/data/src/reader";
import * as SecureStore from "expo-secure-store";
import SemanticReader from "./src/SemanticReader";
import { MotionProvider, MotionPressable as Pressable, ScreenTransition } from "./src/Motion";
import GoogleMark from "./src/GoogleMark";
import { signInWithGoogleNative, signInWithGoogleBrowserFallback, signInWithBrowser } from "./src/auth/google";
import { rewritePublicationHtml } from "./src/images-core";
import { LocaleProvider, useLocale } from "./src/i18n/LocaleProvider";
import LocaleFlag from "./src/i18n/LocaleFlag";
import AccountPane from "./src/AccountPane";
import PublicationImage from "./src/PublicationImage";
import { materializePublicationImageDimensions } from "./src/publication-html";
import { readCatalogue, writeCatalogue, useCatalogueSearch } from "./src/native-core";
import OfflinePdf from "./src/OfflinePdf";
import CachedCover, { warmCover } from "./src/CachedCover";
import { getReadingOrder } from "../../packages/domain/src/reading-order";
import { findKnownTranslator } from "../web/src/components/translator-profiles";
import { discordReadingUrl, LanguageStripe } from "./src/BookExtras";
WebBrowser.maybeCompleteAuthSession();
const colors = [
  "#78513e",
  "#566049",
  "#9b6749",
  "#454b3b",
  "#875041",
  "#75674e",
];
function AppContent() {
  const { locale, setLocale, t, options } = useLocale();
  const [tab, setTab] = useState("library");
  const [books, setBooks] = useState<Book[]>(
    repository ? [] : (seedBooks as Book[]),
  );
  const [publications, setPublications] = useState<Omit<Publication, "html">[]>(
    repository ? [] : (seedPublications as Publication[]),
  );
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("");
  const [school, setSchool] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [book, setBook] = useState<Book | null>(null);
  const [publication, setPublication] = useState<Omit<Publication, "html"> | null>(null);
  const [reader, setReader] = useState(false);
  const [originalOnly, setOriginalOnly] = useState(false);
  const [quickBook, setQuickBook] = useState<string | null>(null);
  const [readingProgress, setReadingProgress] = useState(0);
  useEffect(()=>{let alive=true;setReadingProgress(0);setQuickBook(null);if(book&&repository&&!reader){const r=new ReaderRepository(repository.client);void Promise.all([r.manifest(book.id),r.position(book.id).catch(()=>null),SecureStore.getItemAsync('reading.'+(user?.id||'guest')+'.'+book.id)]).then(([m,remote,raw])=>{let saved=remote;try{const local=JSON.parse(raw||'null');if(local&&(!saved||local.updatedAt>saved.updatedAt))saved=local;}catch{}if(alive&&m?.processing_status==="ready"){setQuickBook(book.id);if(saved?.revision===m.revision)setReadingProgress(saved?.progress||0);}}).catch(()=>{});}return()=>{alive=false;};},[book?.id,user?.id,reader]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [profileName, setProfileName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  function openEditor(kind: "livro" | "texto", id: string) {
    const web = process.env.EXPO_PUBLIC_WEB_URL || projectConfig.webUrl;
    void WebBrowser.openBrowserAsync(web.replace(/\/$/, "") + "/#/admin/" + kind + "/" + id);
  }
  const { width } = useWindowDimensions();
  const { books: matches, searching } = useCatalogueSearch(books, query, topic, school);
  const visible = useMemo(() => prioritizeBooksByLocale(matches, locale), [matches, locale]);
  const [showTranslator, setShowTranslator] = useState(false);
  useEffect(() => setShowTranslator(false), [book?.id]);
  const translator = findKnownTranslator(book?.translators);
  const readingRails = useMemo(() => (topic ? TOPICS.filter(x => x.id === topic) : TOPICS)
    .map(x => ({ ...x, steps: getReadingOrder(books, x.id, locale) }))
    .filter(x => x.steps.length), [books, topic, locale]);
  // Warm only a small number of public covers; React Native's native image cache
  // handles rendering and avoids a burst of network calls.
  useEffect(() => {
    let cancelled = false;
    const covers = visible.filter(b => b.status === "published" && b.cover_url?.startsWith("https://"))
      .slice(0, 12);
    async function warm() {
      for (let i = 0; i < covers.length && !cancelled; i += 3) {
        await Promise.allSettled(covers.slice(i, i + 3).map(async b => { if (!await warmCover(b)) await Image.prefetch(b.cover_url!); }));
      }
    }
    void warm();
    return () => { cancelled = true; };
  }, [visible]);
  const [attempt, setAttempt] = useState(0);
  const [body, setBody] = useState<{
    item: typeof publication; attempt: number; html?: string; failed?: boolean;
  }>();
  useEffect(() => {
    if (!publication || !repository) return;
    let active = true;
    repository.publication(publication.id).then(
      item => { if (active) setBody({ item: publication, attempt, html: item.html }); },
      () => { if (active) setBody({ item: publication, attempt, failed: true }); },
    );
    return () => { active = false; };
  }, [publication, attempt]);
  const currentBody = body?.item === publication && body?.attempt === attempt ? body : undefined;
  const html = repository ? currentBody?.html :
    (seedPublications as Publication[]).find(p => p.id === publication?.id)?.html;
  const catalogueVersion = useRef(0);
  async function load() {
    if (!repository) return;
    const version = ++catalogueVersion.current;
    setRefreshing(true);
    let live = false;
    void readCatalogue().then(cached => {
      if (!live && cached && version === catalogueVersion.current) {
        setBooks(current => current.length ? current : cached.books);
        setPublications(current => current.length ? current : cached.publications);
      }
    });
    try {
      const [b, p] = await Promise.all([
        repository.books(),
        repository.publicationSummaries(),
      ]);
      if (version !== catalogueVersion.current) return;
      live = true;
      setBooks(b);
      setPublications(p);
      setError("");
      void writeCatalogue(b, p).catch(() => {});
    } catch {
      if (version !== catalogueVersion.current) return;
      setError(
        t("error.collection"),
      );
    } finally {
      if (version === catalogueVersion.current) setRefreshing(false);
    }
  }
  useEffect(() => {
    if (!client) return;
    let alive = true,
      sequence = 0,
      previousId: string | undefined;
    const sync = async (u: User | null) => {
      if (!alive) return;
      const current = ++sequence;
      if (previousId !== u?.id) {
        previousId = u?.id;
        catalogueVersion.current++;
        setBook(null);
        setPublication(null);
        setReader(false);
        setBooks([]);
        setPublications([]);
      }
      setUser(u);
      setAvatarUrl(null);
      setProfileName(u?.user_metadata.full_name || "");
      setRole(null);
      const catalogue = load();
      if (u) {
        await client!.rpc("claim_owner");
        if (!alive || current !== sequence) return;
        const [r, p] = await Promise.all([
          repository!.role().catch(() => null),
          repository!.profile(u.id).catch(() => null),
        ]);
        if (alive && current === sequence) {
          setRole(r);
          setDisplayName(
            p?.display_name || u.user_metadata.full_name || "Leitor",
          );
          setProfileName(p?.display_name || u.user_metadata.full_name || "");
          setAvatarUrl(p?.avatar_url || null);
          if (canManage(r)) void load();
        }
      }
      await catalogue;
    };
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => void sync(session?.user || null), 0);
    });
    return () => {
      alive = false;
      catalogueVersion.current++;
      data.subscription.unsubscribe();
    };
  }, []);
  const back = () => {
    if (reader) setReader(false);
    else {
      setBook(null);
      setPublication(null);
    }
  };
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (book || publication || reader) {
        back();
        return true;
      }
      if (tab !== "library") {
        setTab("library");
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [book, publication, reader, tab]);
  async function login() {
    if (!client) {
      Alert.alert(
        "Prévia",
        "O login será ativado ao conectar os serviços da biblioteca.",
      );
      return;
    }
    try {
      await signInWithGoogleNative();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Não foi possível entrar.";
      Alert.alert(
        "Login Google",
        message,
        [
          { text: "Cancelar", style: "cancel" },
          {
            text: "Usar navegador",
            onPress: () => {
              void signInWithGoogleBrowserFallback().catch((fallbackError) =>
                Alert.alert(
                  "Login",
                  fallbackError instanceof Error
                    ? fallbackError.message
                    : "Não foi possível entrar.",
                ),
              );
            },
          },
        ],
      );
    }
  }
  async function discordLogin() {
    try { await signInWithBrowser("discord"); }
    catch (e) { Alert.alert("Discord", e instanceof Error ? e.message : t("common.retry")); }
  }
  async function saveProfile() {
    try {
      await repository?.saveProfile({ display_name: profileName.trim() });
      setDisplayName(profileName.trim());
      Alert.alert("Perfil", "Nome atualizado.");
    } catch {
      Alert.alert("Perfil", "Não foi possível salvar.");
    }
  }
  async function changePhoto() {
    if (!repository || !user || uploadingPhoto) return;
    setUploadingPhoto(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8,
        base64: true,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (result.canceled) return;
      const photo = result.assets[0];
      if (!photo.base64) throw new Error("Não foi possível abrir essa foto.");
      const profile = await repository.uploadAvatar(decode(photo.base64));
      setAvatarUrl(profile.avatar_url);
      Alert.alert("Foto de perfil", "Foto atualizada.");
    } catch (error) {
      Alert.alert("Foto de perfil", error instanceof Error ? error.message : "Não foi possível enviar a foto.");
    } finally {
      setUploadingPhoto(false);
    }
  }
  const switchTab = (next: string) => {
    setTab(next);
    setBook(null);
    setPublication(null);
    setReader(false);
    setTopic("");
    setSchool("");
  };
  const cover = (b: Book, large = false) => (
    <View
      style={[
        s.cover,
        { backgroundColor: colors[b.title.charCodeAt(0) % colors.length] },
        large
          ? { width: 200, height: 300, alignSelf: "center" }
          : { width: "100%", aspectRatio: 2 / 3 },
      ]}
    >
      {b.cover_url ? (
        <CachedCover key={b.id + ":" + b.cover_url} book={b}/>
      ) : (
        <View style={s.typeCover}>
          <Text style={s.coverTopic}>{topicLabelLocalized(b.topics[0], locale)}</Text>
          <View style={s.coverLine} />
          <Text
            numberOfLines={5}
            style={[s.coverTitle, large && { fontSize: 29 }]}
          >
            {b.title}
          </Text>
          <Text style={s.coverAuthor}>
            {b.authors.join(" · ") || "Biblioteca da Tipologia"}
          </Text>
          <Text style={s.coverNote}>CAPA A CADASTRAR</Text>
        </View>
      )}
    </View>
  );
  const richHtml = useMemo(() => materializePublicationImageDimensions(html || ""), [html]);
  const publicationHTMLElementModels = useMemo(
    () => ({
      "bdt-inline-img": HTMLElementModel.fromCustomModel({
        tagName: "bdt-inline-img",
        contentModel: HTMLContentModel.textual,
      }),
      "bdt-block-img": HTMLElementModel.fromCustomModel({
        tagName: "bdt-block-img",
        contentModel: HTMLContentModel.block,
      }),
    }),
    [],
  );
      const publicationRenderers = useMemo(
    () => {
      const renderImage = ({ tnode }: any, inlineHint = false) => (
        <PublicationImage
          src={tnode?.attributes?.src || ""}
          alt={tnode?.attributes?.alt || ""}
          contentWidth={Math.max(1, width - 40)}
          widthHint={tnode?.attributes?.width}
          heightHint={tnode?.attributes?.height}
          styleHint={tnode?.attributes?.style || ""}
          alignHint={tnode?.attributes?.align || ""}
          inlineHint={inlineHint}
        />
      );

      return {
        img: (props: any) => renderImage(props, false),
        "bdt-inline-img": (props: any) => renderImage(props, true),
        "bdt-block-img": (props: any) => renderImage(props, false),
      };
    },
    [width],
  );
  const tagsStyles = {
    body: { color: "#352c25", fontSize: 18, lineHeight: 29 },
    p: { marginBottom: 16 },
    a: { color: "#8f4632" },
    h1: { fontSize: 27 },
    h2: { fontSize: 23 },
    img: { maxWidth: width - 40 },
  };
  return (
    <SafeAreaView style={s.safe} edges={["top", "left", "right", "bottom"]}>
      <StatusBar style="dark" />
      <View style={s.top}>
        {book || publication ? (
          <Pressable accessibilityLabel={t("common.back")} onPress={back} style={s.back}>
            <AppIcon name="arrow-back" size={23} color="#352c25" />
          </Pressable>
        ) : (
          <Pressable accessibilityLabel="Biblioteca da Tipologia — início" onPress={() => switchTab("library")} style={{flexDirection:"row",alignItems:"center"}}>
            <Image source={locale === "en" ? require("../web/public/brand-wordmark-en.png") : locale === "es" ? require("../web/public/brand-wordmark-es.png") : require("../web/public/brand-wordmark-pt.png")} style={{width:180,height:48}} resizeMode="contain"/>
          </Pressable>
        )}
        <Text style={s.topLabel}>
          {reader ? t("mobile.reading") : book ? t("mobile.book") : publication ? t("mobile.text") : ""}
        </Text>
        {canManage(role) && !reader && (book || publication) && (
          <Pressable accessibilityLabel={"Editar " + (book?.title || publication?.title)} style={s.user} onPress={() => book ? openEditor("livro", book.id) : publication && openEditor("texto", publication.id)}>
            <AppIcon name="pencil-outline" size={19} color="#8f4632" />
          </Pressable>
        )}
        <Pressable
          accessibilityLabel={t("nav.account")}
          onPress={() => switchTab("account")}
          style={s.user}
        >
          <AppIcon name="person-outline" size={20} color="#594a3b" />
        </Pressable>
      </View>
      {!repository && !book && !publication && (
        <View style={s.preview}>
          <Text style={s.previewText}>
            {t("mobile.preview")}
          </Text>
        </View>
      )}
      <ScreenTransition transitionKey={`${reader ? "reader" : "page"}:${book?.id || publication?.id || tab}`}>
      {reader && book ? (
        <SemanticReader key={book.id+":"+originalOnly} book={book} originalOnly={originalOnly} onClose={()=>setReader(false)} />
      ) : book ? (
        <ScrollView contentContainerStyle={s.content}>
          {cover(book, true)}
          <View style={{alignSelf:"center", width:200}}><LanguageStripe language={book.language}/></View>
          <View style={s.tags}>
            {book.topics.map((t) => (
              <Text style={s.tag} key={t}>
                {topicLabel(t)}
              </Text>
            ))}
          </View>
          <Text style={s.heading}>{book.title}</Text>
          <Text style={s.subtitle}>
            {book.authors.join(", ") || t("common.authorPending")}
          </Text>
          <View style={s.metadata}>
            <View style={{width:"48%", marginBottom:20}}>
              <Text style={s.metaLabel}>{t("book.translation")}</Text>
              <Pressable disabled={!translator} onPress={() => setShowTranslator(v => !v)} accessibilityState={{expanded:showTranslator}}>
                <Text style={[s.metaValue,translator && {textDecorationLine:"underline",textDecorationStyle:"dotted"}]}>{book.translators.join(", ") || t("common.notProvided")}</Text>
              </Pressable>
            </View>
            {[
              [t("book.publication"), book.published_date || t("common.notProvided")],
              [t("book.language"), book.language ? bookLanguageLabel(book.language, locale) : t("common.notProvidedMasc")],
              [t("book.edition"), book.edition || t("common.notProvided")],
            ].map(([label, value]) => (
              <View key={label} style={{ width: "48%", marginBottom: 20 }}>
                <Text style={s.metaLabel}>{label}</Text>
                <Text style={s.metaValue}>{value}</Text>
              </View>
            ))}
          </View>
          {quickBook === book.id && <Pressable style={s.primary} onPress={() => {setOriginalOnly(false);setReader(true);}}>
            <AppIcon name="book-outline" size={20} color="#fff" />
            <Text style={s.white}>{readingProgress>0&&readingProgress<.995?t("book.quickContinue", { progress: Math.round(readingProgress*100) }):t("book.quickRead")}</Text>
          </Pressable>}
          <Pressable style={quickBook === book.id ? s.secondary : s.primary} onPress={() => {setOriginalOnly(true);setReader(true);}}>
            <AppIcon name="book-outline" size={20} color={quickBook === book.id ? "#914732" : "#fff"}/>
            <Text style={quickBook === book.id ? {color:"#914732",fontWeight:"600",fontSize:15} : s.white}>{t("book.openOriginal")}</Text>
          </Pressable>
          <OfflinePdf key={book.id} book={book}/>
          {discordReadingUrl(book) && <Pressable onPress={() => void Linking.openURL(discordReadingUrl(book)!)} style={{paddingVertical:12}}>
            <Text style={s.link}>{locale === "pt" ? "Difícil de ler? Leia no Discord" : locale === "es" ? "¿Difícil de leer? Lee en Discord" : "Hard to read? Read on Discord"} ↗</Text>
          </Pressable>}
          {book.description ? (
            <Text style={s.body}>{book.description}</Text>
          ) : null}
          {showTranslator && translator && <ScreenTransition transitionKey={translator.name}>
            <View style={{borderTopWidth:1,borderBottomWidth:1,borderColor:"#d9ccba",paddingVertical:16,gap:8}}>
              <View style={{flexDirection:"row",alignItems:"center",gap:12}}>
                {translator.avatar && <Image source={{uri:projectConfig.webUrl.replace(/\/$/,"")+translator.avatar}} style={{height:44,width:44,borderRadius:22}}/>}
                <View style={{flex:1}}><Text style={s.metaValue}>{translator.name}</Text><Text style={s.bookAuthor}>{translator.tag}</Text></View>
                <Text style={s.metaLabel}>{locale==="pt"?"Sobre a tradução":locale==="es"?"Sobre la traducción":"About the translation"}</Text>
              </View>
              <Text style={s.body}>{translator.bio}</Text>
            </View>
          </ScreenTransition>}
          <Comments kind="book" id={book.id} userId={user?.id} role={role} />
        </ScrollView>
      ) : publication ? (
        <ScrollView contentContainerStyle={s.content}>
          <Text style={s.eyebrow}>
            {publication.topics.map((x) => topicLabelLocalized(x, locale)).join(" · ")}
          </Text>
          <Text style={s.heading}>{publication.title}</Text>
          <Text style={s.subtitle}>
            {publication.author_name || t("publication.archiveText")}
          </Text>
          {publication.source_url && (
            <Pressable
              onPress={() => void Linking.openURL(publication.source_url!)}
            >
              <Text style={s.link}>{t("common.originalDocument")} ↗</Text>
            </Pressable>
          )}
          {currentBody?.failed ? (
            <Pressable onPress={() => setAttempt(n => n + 1)}>
              <Text style={s.link}>{t("common.retry")}</Text>
            </Pressable>
          ) : html === undefined ? (
            <ActivityIndicator accessibilityLabel={t("common.loading")} color="#914732" />
          ) : <RenderHTML
            enableCSSInlineProcessing={true}
            enableUserAgentStyles={true}
            contentWidth={width - 40}
            source={{ html: richHtml }}
            customHTMLElementModels={publicationHTMLElementModels}
            renderers={publicationRenderers}
            tagsStyles={tagsStyles}
            ignoredDomTags={["script", "iframe", "object", "embed", "style"]}
            renderersProps={{
              a: {
                onPress: (_event, href) => {
                  if (/^https:\/\//.test(href)) void Linking.openURL(href);
                },
              },
              img: { enableExperimentalPercentWidth: true },
            }}
          />}
          <Comments
            kind="publication"
            id={publication.id}
            userId={user?.id}
            role={role}
          />
        </ScrollView>
      ) : tab === "library" ? (
        <FlatList
          key="books"
          data={visible}
          numColumns={2}
          keyExtractor={(b) => b.id}
          contentContainerStyle={s.catalogue}
          columnWrapperStyle={{ gap: 20 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={load}
              tintColor="#8f4632"
            />
          }
          ListHeaderComponent={
            <>
              <Text style={s.eyebrow}>{t("library.eyebrow")}</Text>
              <Text style={s.heading}>{t("library.title")}</Text>
              <Text style={s.subtitle}>
                {t("library.subtitle")}
              </Text>
              <View style={s.search}>
                <AppIcon name="search-outline" size={21} color="#7c6b57" />
                <TextInput
                  placeholder={t("library.searchPlaceholder")}
                  value={query}
                  onChangeText={setQuery}
                  style={s.searchInput}
                  accessibilityLabel={t("library.searchLabel")}
                />
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={s.filters}
              >
                {[{ id: "", label: t("library.allTopics") }, ...TOPICS].map((t) => (
                  <Pressable
                    key={t.id}
                    onPress={() => {
                      setTopic(t.id);
                      setSchool("");
                    }}
                    style={[s.filter, topic === t.id && s.filterActive]}
                  >
                    <Text
                      style={[
                        s.filterText,
                        topic === t.id && { color: "#fff8ed" },
                      ]}
                    >
                      {t.id ? topicLabelLocalized(t.id, locale) : t.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              {topic === "socionics" && (
                <ScrollView horizontal style={{ marginBottom: 18 }}>
                  {["", ...SCHOOLS].map((sc) => (
                    <Pressable
                      key={sc}
                      onPress={() => setSchool(sc)}
                      style={[s.filter, school === sc && s.filterActive]}
                    >
                      <Text
                        style={[
                          s.filterText,
                          school === sc && { color: "white" },
                        ]}
                      >
                        {sc || t("mobile.allSchools")}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              )}
              <View style={s.section}>
                <Text style={s.sectionHeading}>{t("library.explore")}</Text>
                <Text style={s.count}>{searching ? "…" : visible.length} {visible.length === 1 ? t("library.bookOne") : t("library.bookMany")}</Text>
              </View>
              {error && <Text style={s.error}>{error}</Text>}
            </>
          }
          renderItem={({ item, index }) => (
            <Pressable
              entryDelay={index < 6 ? index * 20 : undefined}
              style={s.bookCard}
              onPress={() => setBook(item)}
              accessibilityRole="button"
              accessibilityLabel={"Ler " + item.title}
            >
              {cover(item)}
              <LanguageStripe language={item.language}/>
              <Text style={s.category}>{topicLabelLocalized(item.topics[0], locale)}</Text>
              <Text numberOfLines={2} style={s.bookTitle}>
                {item.title}
              </Text>
              <Text style={s.bookAuthor} numberOfLines={1}>
                {item.authors.join(", ") || t("common.authorPending")}
              </Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={s.empty}>
              {searching ? <ActivityIndicator color="#914732"/> : <Text style={s.subtitle}>{t("mobile.noBooks")}</Text>}
            </View>
          }
          ListFooterComponent={!query.trim() && readingRails.length ? <View style={{paddingTop:18,gap:20}}>
            <Text style={s.sectionHeading}>{locale === "pt" ? "Ordem de leitura" : locale === "es" ? "Orden de lectura" : "Reading order"}</Text>
            {readingRails.map(rail => <View key={rail.id}>
              <Text style={[s.metaValue,{marginBottom:12}]}>{topicLabelLocalized(rail.id,locale)}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:14}}>
                {rail.steps.map(({position,book:entry}) => <Pressable key={entry.id} style={{width:108}} onPress={() => setBook(entry)}>
                  {cover(entry)}<Text style={s.category}>{position}. {entry.title}</Text>
                </Pressable>)}
              </ScrollView>
            </View>)}
          </View> : null}
        />
      ) : tab === "texts" || tab === "articles" ? (
        <ScrollView
          contentContainerStyle={s.content}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={load} />
          }
        >
          <Text style={s.eyebrow}>
            {tab === "texts" ? t("publication.foundations") : t("publication.perspectives")}
          </Text>
          <Text style={s.heading}>
            {tab === "texts" ? t("publication.readings") : t("publication.articles")}
          </Text>
          <Text style={s.subtitle}>
            {tab === "texts"
              ? t("publication.readingsSubtitle")
              : t("publication.articlesSubtitle")}
          </Text>
          {publications
            .filter((p) =>
              tab === "texts" ? p.kind === "base_text" : p.kind !== "base_text",
            )
            .map((p, i) => (
              <Pressable
                key={p.id}
                style={s.publication}
                onPress={() => setPublication(p)}
              >
                <Text style={s.pubNumber}>
                  {String(i + 1).padStart(2, "0")}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={s.category}>
                    {p.topics.map(topicLabel).join(" · ")}
                  </Text>
                  <Text style={s.pubTitle}>{p.title}</Text>
                  <Text style={s.bookAuthor}>{p.summary}</Text>
                </View>
                <AppIcon name="arrow-forward" size={20} color="#914732" />
              </Pressable>
            ))}
          {!publications.some((p) =>
            tab === "texts" ? p.kind === "base_text" : p.kind !== "base_text",
          ) && (
            <View style={s.empty}>
              <Text style={s.subtitle}>
                {t("mobile.publicationsSoon")}
              </Text>
            </View>
          )}
        </ScrollView>
      ) : (
        <AccountPane
          user={user}
          role={role}
          displayName={displayName}
          profileName={profileName}
          avatarUrl={avatarUrl}
          uploadingPhoto={uploadingPhoto}
          locale={locale}
          options={options}
          t={t}
          setLocale={setLocale}
          onProfileNameChange={setProfileName}
          onChangePhoto={changePhoto}
          onSaveProfile={saveProfile}
          onLogin={login}
          onDiscordLogin={discordLogin}
          onOpenWeb={(route) => void WebBrowser.openBrowserAsync(projectConfig.webUrl.replace(/\/$/,"") + "/#/" + route)}
          onOpenAdmin={() => {
            const web = process.env.EXPO_PUBLIC_WEB_URL || projectConfig.webUrl;
            void WebBrowser.openBrowserAsync(web.replace(/\/$/, "") + "/#/admin");
          }}
          onLogout={() => void client?.auth.signOut()}
        />
      )}
      </ScreenTransition>
      {!reader && (
        <View style={s.bottom}>
          {[
            ["library", t("nav.library")],
            ["texts", t("nav.readings")],
            ["articles", t("nav.articles")],
            ["account", t("nav.accountShort")],
          ].map(([id, label]) => (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === id }}
              onPress={() => switchTab(id)}
              style={s.navItem}
            >
              <View style={[s.tabSymbol, tab === id && s.tabSymbolActive]}>
                <TabIcon tab={id} active={tab === id} />
              </View>
              <Text
                style={[
                  s.navText,
                  tab === id && { color: "#914732", fontWeight: "700" },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <LocaleProvider><MotionProvider><AppContent /></MotionProvider></LocaleProvider>
    </SafeAreaProvider>
  );
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f4eee4" },
  top: {
    paddingHorizontal: 20,
    height: 68,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderColor: "#e0d4c3",
    gap: 12,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  logo: { width: 44, height: 44, resizeMode: "contain" },
  googleButton: { backgroundColor: "#fff", borderColor: "#747775", borderWidth: 1, borderRadius: 5, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, padding: 14, marginVertical: 16 },
  googleText: { color: "#1f1f1f", fontSize: 14, fontWeight: "500" },
  brandTitle: { fontFamily: "serif", fontSize: 21, color: "#352c25" },
  brandSub: { fontFamily: "serif", fontSize: 14, color: "#665543" },
  topLabel: { flex: 1, fontSize: 11, letterSpacing: 2, color: "#7d6953" },
  back: { padding: 10, marginLeft: -10 },
  user: {
    width: 37,
    height: 37,
    borderRadius: 20,
    backgroundColor: "#e5daca",
    alignItems: "center",
    justifyContent: "center",
  },
  preview: {
    backgroundColor: "#e9dfce",
    paddingHorizontal: 20,
    paddingVertical: 9,
  },
  previewText: { fontSize: 11, color: "#6e5b42" },
  content: { padding: 20, paddingTop: 28, paddingBottom: 40 },
  catalogue: { padding: 20, paddingTop: 28, paddingBottom: 30 },
  eyebrow: {
    fontSize: 10,
    color: "#914732",
    letterSpacing: 2,
    fontWeight: "700",
    textTransform: "uppercase",
    marginBottom: 14,
  },
  heading: {
    fontWeight: "700", letterSpacing: -0.5,
    fontSize: 32,
    lineHeight: 39,
    color: "#352c25",
    marginBottom: 14,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 22,
    color: "#766b60",
    marginBottom: 23,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#fffaf3",
    borderWidth: 1,
    borderColor: "#d9ccba",
    borderRadius: 6,
    paddingHorizontal: 14,
    height: 53,
    marginBottom: 20,
  },
  searchInput: { flex: 1, fontSize: 14, color: "#352c25" },
  filters: { marginBottom: 20 },
  filter: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#dccfbd",
    borderRadius: 5,
    marginRight: 9,
  },
  filterActive: { backgroundColor: "#665340", borderColor: "#665340" },
  filterText: { fontSize: 12, color: "#6e5f4d" },
  section: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 22,
  },
  sectionHeading: { fontSize: 20, fontWeight: "700", letterSpacing: -0.5, color: "#352c25" },
  count: { fontSize: 12, color: "#766b60" },
  bookCard: { flex: 1, maxWidth: "47%", marginBottom: 28 },
  cover: {
    borderRadius: 5,
    overflow: "hidden",
    elevation: 3,
    shadowColor: "#392719",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.16,
    shadowRadius: 8,
  },
  typeCover: {
    flex: 1,
    alignItems: "center",
    padding: 17,
    borderLeftWidth: 5,
    borderColor: "#00000018",
  },
  coverTopic: {
    fontSize: 9,
    color: "#e9d8bc",
    textTransform: "uppercase",
    letterSpacing: 1,
    textAlign: "center",
  },
  coverLine: {
    height: 1,
    backgroundColor: "#dec8a366",
    width: 25,
    marginVertical: 19,
  },
  coverTitle: {
    fontFamily: "serif",
    fontSize: 21,
    lineHeight: 26,
    color: "#faecd6",
    textAlign: "center",
  },
  coverAuthor: {
    marginTop: "auto",
    paddingTop: 12,
    fontSize: 10,
    lineHeight: 14,
    color: "#f7e9d3",
    textAlign: "center",
  },
  coverNote: { fontSize: 7, letterSpacing: 1, color: "#d8c5a9", marginTop: 13 },
  category: {
    fontSize: 9,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#7a6b56",
    marginTop: 14,
    marginBottom: 6,
  },
  bookTitle: {
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
    color: "#352c25",
  },
  bookAuthor: { fontSize: 12, lineHeight: 19, color: "#766b60", marginTop: 5 },
  empty: { paddingVertical: 50, alignItems: "center" },
  tags: {
    flexDirection: "row",
    gap: 7,
    flexWrap: "wrap",
    marginTop: 25,
    marginBottom: 18,
  },
  tag: {
    fontSize: 11,
    color: "#67543c",
    backgroundColor: "#e6dccb",
    padding: 7,
    borderRadius: 4,
  },
  metadata: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    padding: 18,
    paddingBottom: 0,
    backgroundColor: "#eee4d4",
    borderRadius: 6,
    marginBottom: 25,
  },
  metaLabel: { fontSize: 12, color: "#766b60", marginBottom: 6 },
  metaValue: { fontSize: 15, color: "#352c25" },
  primary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: "#914732",
    padding: 15,
    minHeight: 48,
    borderRadius: 6,
    marginVertical: 8,
  },
  secondary: {
    padding: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cdbda6",
    borderRadius: 5,
    marginVertical: 10,
  },
  white: { color: "#fff8ed", fontSize: 15, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 27, marginTop: 25, color: "#352c25" },
  readerLink: { padding: 12, alignItems: "center" },
  link: { fontSize: 13, color: "#914732", paddingVertical: 12 },
  publication: {
    flexDirection: "row",
    gap: 16,
    alignItems: "center",
    paddingVertical: 24,
    borderBottomWidth: 1,
    borderColor: "#daccb8",
  },
  pubNumber: { fontSize: 27, fontFamily: "serif", color: "#ac9375" },
  pubTitle: {
    fontSize: 22,
    lineHeight: 29,
    fontWeight: "700", letterSpacing: -0.5,
    color: "#352c25",
    marginVertical: 10,
  },
  account: {
    backgroundColor: "#fffaf2",
    borderWidth: 1,
    borderColor: "#dbcebc",
    borderRadius: 8,
    padding: 25,
    alignItems: "center",
    marginTop: 20,
  },
  profileInput: {
    width: "100%",
    borderWidth: 1,
    borderColor: "#d9cbb8",
    padding: 12,
    borderRadius: 5,
    marginTop: 22,
    fontSize: 16,
  },
  bottom: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 12,
    marginBottom: 8,
    paddingVertical: 7,
    backgroundColor: "#fffaf2",
    borderWidth: 1,
    borderColor: "#ded2bf",
    borderRadius: 26,
    elevation: 5,
    shadowColor: "#392b23",
    shadowOpacity: 0.1,
    shadowRadius: 12,
  },
  navItem: { flex: 1, alignItems: "center", gap: 5, paddingVertical: 7, borderRadius: 18 },
  tabSymbol: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 5 },
  tabSymbolActive: { backgroundColor: "#f1e0d1" },
  navText: { fontWeight: "500", fontSize: 11, color: "#877965" },
  error: { padding: 15, color: "#963d2c" },
});

