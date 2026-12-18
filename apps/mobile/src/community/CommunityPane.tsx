import Svg,{Circle} from "react-native-svg";
import {SafeAreaView} from "react-native-safe-area-context";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Clipboard, FlatList, Image, KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, Share, StyleSheet, ToastAndroid, View, type TextStyle } from "react-native";
import { Text, TextInput } from "../Typography";
import { Ionicons } from "@expo/vector-icons";
import { MotionPressable, ScreenTransition, useReducedMotion } from "../Motion";
import { useLocale } from "../i18n/LocaleProvider";
import { canManage, type Publication, type Role } from "../../../../packages/domain/src";
import type { User } from "@supabase/supabase-js";
import * as api from "./api";
import type { FeedPost, FeedMode, Kind, PublicProfile, Reply, Notification, Report } from "./api";
import {Feed,Profile} from "../PsiuStyles";
import { palette, typography } from "../theme";
import { useCommunityCopy } from "./copy";
import type { CommunityRoute } from "./routes";
import { projectConfig } from "../../../../packages/domain/src/project-config";

const {background:paper,surface:card,ink,muted,accent,border:line,selected:tint}=palette;
type IconName = React.ComponentProps<typeof Ionicons>["name"];
const kinds: Record<Kind, IconName> = { post: "chatbubble-outline", article: "document-text-outline", poll: "stats-chart-outline" };
type Identity = { name: string; avatar: string | null };
type Props = {
  active: boolean; user: User | null; role: Role | null; me: PublicProfile | null; profileReady: boolean;
  route: CommunityRoute; navigate: (route: CommunityRoute) => void; back: () => void;
  identity: Identity; reloadProfile: () => Promise<void>; onLogin: () => void;
  onSaveName: (name: string) => Promise<void>; onChangePhoto: () => Promise<void>; uploadingPhoto: boolean;
  articles: Omit<Publication, "html">[]; openArticle: (p: Omit<Publication, "html">) => void;
};
type Shared = Props & { participate: () => boolean; fail: (err: unknown) => void; changed: () => void };

function Icon({name, size=21, color=muted}: {name:IconName;size?:number;color?:string}) {
  return <Ionicons name={name} size={size} color={color}/>;
}
function IconButton({icon,label,onPress,color,disabled}: {icon:IconName;label:string;onPress:()=>void;color?:string;disabled?:boolean}) {
  return <MotionPressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} style={s.iconBtn}><Icon name={icon} color={color}/></MotionPressable>;
}
function Button({label,onPress,quiet=false,disabled=false,icon}: {label:string;onPress:()=>void;quiet?:boolean;disabled?:boolean;icon?:IconName}) {
  return <MotionPressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[s.button,quiet&&s.quiet,disabled&&s.disabled]}>{icon&&<Icon name={icon} size={16} color={quiet?accent:card}/>}<Text style={[s.buttonText,quiet&&s.quietText]}>{label}</Text></MotionPressable>;
}
const Avatar = memo(function Avatar({name,uri,size=42}: {name?:string|null;uri?:string|null;size?:number}) {
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[uri]);
  return <View style={[s.avatar,{width:size,height:size,borderRadius:size/2}]}>
    {uri?.startsWith("https://")&&!failed ? <Image source={{uri}} style={{width:size,height:size,borderRadius:size/2}} onError={()=>setFailed(true)} resizeMode="cover"/> : name ? <Text style={[s.avatarLetter,{fontSize:size*.39}]}>{name.trim().charAt(0).toUpperCase()}</Text> : <Icon name="person-outline" size={size*.52}/>}
  </View>;
});
function State({loading=false,message,retry}: {loading?:boolean;message?:string;retry?:()=>void}) {
  const c=useCommunityCopy();
  return <View style={s.state}>{loading?<ActivityIndicator color={accent}/>:<><Text style={s.muted}>{message||c("empty")}</Text>{retry&&<Button quiet label={c("retry")} onPress={retry}/>}</>}</View>;
}
function fieldStyle(multiline=false) {return [s.input,multiline&&s.multiline];}
function Field({label,value,change,maxLength,placeholder,multiline=false}: {label:string;value:string;change:(value:string)=>void;maxLength:number;placeholder?:string;multiline?:boolean}) {
  return <View style={s.field}><Text style={s.label}>{label}</Text><TextInput style={fieldStyle(multiline)} accessibilityLabel={label} value={value} onChangeText={change} maxLength={maxLength} placeholder={placeholder} placeholderTextColor={muted} multiline={multiline} textAlignVertical={multiline?"top":"center"} selectionColor="#d9bba5"/></View>;
}
function Top({title,back,children}: {title:string;back?:()=>void;children?:React.ReactNode}) {
  const {t}=useLocale();
  return <View style={s.subHeader}>{back&&<IconButton icon="arrow-back" label={t("common.back")} onPress={back}/>}<Text style={s.subTitle} numberOfLines={1}>{title}</Text>{children}</View>;
}
function Person({person,onPress}: {person:PublicProfile;onPress:()=>void}) {
  return <Pressable accessibilityRole="button" style={s.person} onPress={onPress}><Avatar name={person.account?.display_name||person.username} uri={person.account?.avatar_url}/><View style={s.flex}><Text style={s.name} numberOfLines={1}>{person.account?.display_name||person.username}</Text><Text style={s.muted} numberOfLines={1}>@{person.username}{person.typing?" · "+person.typing:""}</Text></View><Icon name="chevron-forward" size={17}/></Pressable>;
}
function goProfile(navigate:Shared["navigate"],p:{username:string}) {navigate({screen:"profile",username:p.username});}
function Inline({text,style}: {text:string;style?:TextStyle}) {
  // Render text nodes only, never execute user HTML or open unsafe URLs.
  const pieces=text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return <Text style={[s.body,style]} selectable>{pieces.map((p,i)=>p.startsWith("**")&&p.endsWith("**")?<Text key={i} style={{fontWeight:"700"}}>{p.slice(2,-2)}</Text>:p.startsWith("*")&&p.endsWith("*")?<Text key={i} style={{fontStyle:"italic"}}>{p.slice(1,-1)}</Text>:p.startsWith("`")&&p.endsWith("`")?<Text key={i} style={{fontFamily:"monospace"}}>{p.slice(1,-1)}</Text>:p)}</Text>;
}
function ArticleBody({body}: {body:string}) {
  const blocks=body.split(/\n\s*\n/);
  return <View style={{gap:11}}>{blocks.map((block,i)=>{const heading=block.match(/^(#{1,6})\s+(.+)$/);if(heading)return <Text key={i} style={s.articleHeading} selectable>{heading[2]}</Text>;if(block.startsWith(">"))return <View key={i} style={s.quote}><Inline text={block.replace(/^>\s?/gm,"")}/></View>;return <Inline key={i} text={block.replace(/^[-*]\s+/gm,"• ")}/>})}</View>;
}
function Confirm({visible,title,value,onChange,onCancel,onSave,busy}: {visible:boolean;title:string;value:string;onChange:(v:string)=>void;onCancel:()=>void;onSave:()=>void;busy:boolean}) {
  const c=useCommunityCopy();
  return <Sheet visible={visible} close={onCancel} title={title}><Field label={title} value={value} change={onChange} maxLength={500} multiline/><Button label={c("report")} onPress={onSave} disabled={busy||value.trim().length<3}/></Sheet>;
}
function Sheet({visible,close,title,children}: {visible:boolean;close:()=>void;title:string;children:React.ReactNode}) {
  const reduced=useReducedMotion(),c=useCommunityCopy();
  return <Modal transparent visible={visible} animationType={reduced?"none":"slide"} onRequestClose={close} statusBarTranslucent={false}>
    <KeyboardAvoidingView style={s.overlay} behavior="padding"><Pressable style={s.scrim} accessibilityRole="button" accessibilityLabel={c("cancel")} onPress={close}/>
      <View style={s.sheet}><View style={s.handle}/><View style={s.sheetHeading}><Text style={s.subTitle}>{title}</Text><IconButton icon="close" label={c("cancel")} onPress={close}/></View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.sheetBody} showsVerticalScrollIndicator={false}>{children}</ScrollView></View>
    </KeyboardAvoidingView>
  </Modal>;
}
function EditorSheet({visible,initial,close,submit}: {visible:boolean;initial?:FeedPost;close:()=>void;submit:(draft:api.Draft)=>Promise<void>}) {
  const c=useCommunityCopy();const [kind,setKind]=useState<Kind>(initial?.kind||"post");const [title,setTitle]=useState(initial?.title||"");const [body,setBody]=useState(initial?.body||"");const [options,setOptions]=useState(initial?.poll_options?.length?initial.poll_options:["",""]);const [busy,setBusy]=useState(false);
  const valid=kind==="post"?!!body.trim():kind==="article"?!!title.trim()&&!!body.trim():!!title.trim()&&options.every(x=>x.trim())&&new Set(options.map(o=>o.trim().toLowerCase())).size===options.length;
  const reduced=useReducedMotion(),input=useRef<TextInput>(null),selection=useRef({start:0,end:0});
  const limit=kind==="article"?50000:kind==="poll"?1500:2800;
  const left=limit-body.length;
  const dismiss=()=>{if(!busy)close()};
  function format(mark:string) {
    const {start,end}=selection.current;
    const next=body.slice(0,start)+mark+body.slice(start,end)+mark+body.slice(end);
    if(next.length>limit)return;
    setBody(next);
    requestAnimationFrame(()=>{input.current?.focus();input.current?.setSelection(start+mark.length,end+mark.length)});
  }
  return <Modal visible={visible} onRequestClose={dismiss} animationType={reduced?"none":"slide"} transparent={false}>
    <SafeAreaView style={{flex:1,backgroundColor:paper}}>
    <View style={[s.row,{padding:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:line}]}>
      <IconButton icon="close" label={c("cancel")} onPress={dismiss}/>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[s.flex,{fontSize:17,fontWeight:"600",color:ink}]}>{c(initial?"edit":"newPost")}</Text>
    <Button label={c(busy?"publishing":initial?"save":"publish")} disabled={!valid||busy||left<0} onPress={()=>{setBusy(true);void submit({kind,title,body,options}).finally(()=>setBusy(false));}}/>
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:16,gap:16,flexGrow:1}}>
    {!initial&&<View style={s.typeRow}>{(["post","article","poll"] as Kind[]).map(k=><MotionPressable key={k} accessibilityRole="tab" accessibilityState={{selected:k===kind}} style={[s.typeButton,k===kind&&s.typeActive]} onPress={()=>setKind(k)}><Icon name={kinds[k]} size={19} color={k===kind?accent:muted}/><Text style={[s.small,k===kind&&s.activeText]}>{c(k)}</Text></MotionPressable>)}</View>}
    {kind!=="post"&&<Field label={c(kind==="poll"?"question":"articleTitle")} value={title} change={setTitle} maxLength={180}/>}
    <View style={[s.row,{justifyContent:"flex-end"}]}>
      {kind==="article"&&<View style={[s.row,s.flex]}>{["**","*","`"].map((mark,i)=>
        <MotionPressable key={mark} accessibilityRole="button" accessibilityLabel={c((["bold","italic","code"] as const)[i])} onPress={()=>format(mark)} style={[s.quiet,{width:42,height:42,alignItems:"center",justifyContent:"center",borderRadius:10}]}>
          <Text style={{fontSize:18,color:ink,fontWeight:i===0?"bold":"400",fontStyle:i===1?"italic":"normal"}}>{["B","I","<>"][i]}</Text>
        </MotionPressable>)}</View>}
      <View style={{width:58,height:58,alignItems:"center",justifyContent:"center"}}>
        <Svg width={58} height={58} style={StyleSheet.absoluteFill}>
          <Circle cx={29} cy={29} r={26} stroke={line} strokeWidth={3} fill="none"/>
          <Circle cx={29} cy={29} r={26} stroke={left<=20?"#b52d22":accent} strokeWidth={3} fill="none" strokeDasharray={[Math.PI*52,Math.PI*52]} strokeDashoffset={Math.PI*52*Math.max(0,left)/limit} transform="rotate(-90 29 29)"/>
        </Svg>
        <Text style={{color:left<=20?"#b52d22":ink,fontSize:13,fontVariant:["tabular-nums"]}}>{left}</Text>
      </View>
    </View>
    <TextInput ref={input} onSelectionChange={e=>{selection.current=e.nativeEvent.selection}} accessibilityLabel={c(kind==="article"?"articleBody":kind==="poll"?"pollBody":"body")} style={[s.input,s.multiline,{minHeight:kind==="poll"?105:210,flexGrow:kind==="poll"?0:1,fontSize:18,lineHeight:27,backgroundColor:paper,borderWidth:0,paddingHorizontal:2}]} value={body} onChangeText={setBody} multiline placeholder={c(kind==="article"?"articleBody":kind==="poll"?"pollBody":"body")} placeholderTextColor={muted} textAlignVertical="top" maxLength={limit}/>
    {kind==="poll"&&options.map((option,i)=><View key={i} style={s.row}><TextInput style={[s.input,s.flex]} value={option} onChangeText={v=>setOptions(old=>old.map((x,j)=>j===i?v:x))} placeholder={c("option")+" "+(i+1)} placeholderTextColor={muted} maxLength={120}/>{options.length>2&&<IconButton icon="close-circle-outline" label={c("remove")} onPress={()=>setOptions(old=>old.filter((_,j)=>j!==i))}/>}</View>)}
    {kind==="poll"&&options.length<6&&<Button quiet icon="add" label={c("addOption")} onPress={()=>setOptions(o=>[...o,""])}/>}
    </ScrollView>
    </SafeAreaView>
  </Modal>;
}

const PostCard=memo(function PostCard({post,full,shared,onDelete,onUpdate,onReplies}: {post:FeedPost;full?:boolean;shared:Shared;onDelete:()=>void;onUpdate:(post:FeedPost)=>void;onReplies?:()=>void}) {
  const c=useCommunityCopy(),{dateLocale}=useLocale();const reduced=useReducedMotion();
  const own=shared.me?.id===post.author_id,mayDelete=own||canManage(shared.role);
  const [busy,setBusy]=useState(false),[report,setReport]=useState(false),[reason,setReason]=useState(""),[editing,setEditing]=useState(false);
  const anim=useRef(new Animated.Value(1)).current;
  const total=post.vote_counts.reduce((sum,n)=>sum+Number(n),0);
  function heart(){if(reduced)return;anim.setValue(1);Animated.sequence([Animated.timing(anim,{toValue:1.22,duration:75,useNativeDriver:true,isInteraction:false}),Animated.timing(anim,{toValue:1,duration:120,useNativeDriver:true,isInteraction:false})]).start();}
  async function like(){if(busy||!shared.participate()||!shared.me)return;setBusy(true);const next={...post,liked:!post.liked,like_count:Math.max(0,Number(post.like_count)+(post.liked?-1:1))};onUpdate(next);heart();try{await api.toggleLike(post.id,shared.me.id,post.liked)}catch(e){onUpdate(post);shared.fail(e)}finally{setBusy(false)}}
  async function vote(i:number){if(busy||post.my_vote!==null||!shared.participate()||!shared.me)return;setBusy(true);onUpdate({...post,my_vote:i+1,vote_counts:post.vote_counts.map((n,j)=>Number(n)+(i===j?1:0))});try{await api.vote(post.id,shared.me.id,i+1)}catch(e){onUpdate(post);shared.fail(e)}finally{setBusy(false)}}
  function remove(){Alert.alert(c("remove"),c("deleteConfirm"),[{text:c("cancel"),style:"cancel"},{text:c("remove"),style:"destructive",onPress:()=>void api.deletePost(post.id).then(()=>{onDelete();shared.changed()}).catch(shared.fail)}])}
  function share(){const url=projectConfig.webUrl.replace(/\/$/,"")+"/#/comunidade/post/"+encodeURIComponent(post.id);try{Clipboard.setString(url);ToastAndroid.show(c("copied"),ToastAndroid.SHORT);}catch{void Share.share({message:url}).catch(shared.fail);}}
  async function submitReport(){if(!shared.me||busy)return;setBusy(true);try{await api.reportPost(post.id,shared.me.id,reason);setReport(false);setReason("");ToastAndroid.show(c("reportSent"),ToastAndroid.SHORT)}catch(e){shared.fail(e)}finally{setBusy(false)}}
  return <View style={s.post}>
    <View style={s.postHeader}><Pressable style={[s.row,s.flex]} onPress={()=>goProfile(shared.navigate,post)}><Avatar name={post.display_name} uri={post.avatar_url}/><View style={s.flex}><Text style={s.name} numberOfLines={1}>{post.display_name}</Text><Text style={s.small} numberOfLines={1}>@{post.username}{post.typing?" · "+post.typing:""}</Text></View></Pressable><View style={s.meta}><Icon name={kinds[post.kind]} size={15}/><Text style={s.tiny}>{new Date(post.created_at).toLocaleDateString(dateLocale,{day:"numeric",month:"short"})}</Text></View></View>
    {post.title?<Text style={s.postTitle} selectable>{post.title}</Text>:null}
    {post.body?(full&&post.kind==="article"?<ArticleBody body={post.body}/>:<Text style={s.body} numberOfLines={full?undefined:post.kind==="article"?4:12} selectable={!!full}>{post.kind==="article"?post.body.replace(/^[#>*_ -]+/gm,""):post.body}</Text>):null}
    {post.kind==="article"&&!full&&<Pressable onPress={()=>shared.navigate({screen:"post",id:post.id})} style={s.read}><Text style={s.activeText}>{c("read")}</Text><Icon name="arrow-forward" color={accent} size={16}/></Pressable>}
    {post.kind==="poll"&&<View style={s.poll}>{post.poll_options.map((option,i)=>{const percent=total?Math.round(Number(post.vote_counts[i]||0)*100/total):0,selected=post.my_vote===i+1;return <MotionPressable key={i} accessibilityRole="button" accessibilityState={{selected,disabled:post.my_vote!==null}} disabled={busy||post.my_vote!==null} onPress={()=>void vote(i)} style={[s.vote,selected&&s.voteSelected]}><View pointerEvents="none" style={[s.voteBar,{width:`${percent}%`}]}/><Text style={[s.body,s.flex]}>{option}</Text>{selected&&<Icon name="checkmark" size={17} color={accent}/>}<Text style={s.name}>{percent}%</Text></MotionPressable>})}<Text style={s.small}>{total} {c("votes")}</Text></View>}
    <View style={s.actions}><View style={s.actionsGroup}><Pressable accessibilityRole="button" accessibilityLabel={c("like")+" "+post.like_count} accessibilityState={{selected:post.liked,disabled:busy}} disabled={busy} onPress={()=>void like()} style={s.action}><Animated.View style={{transform:[{scale:anim}]}}><Icon name={post.liked?"heart":"heart-outline"} color={post.liked?accent:muted}/></Animated.View><Text style={[s.small,post.liked&&s.activeText]}>{post.like_count}</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={c("replies")+" "+post.reply_count} onPress={()=>full?onReplies?.():shared.navigate({screen:"post",id:post.id})} style={s.action}><Icon name="chatbubble-outline"/><Text style={s.small}>{post.reply_count}</Text></Pressable><IconButton icon="link-outline" label={c("share")} onPress={share}/></View><View style={s.actionsGroup}>{own&&post.kind!=="poll"&&full&&<IconButton icon="pencil-outline" label={c("edit")} onPress={()=>setEditing(true)}/>} {mayDelete&&<IconButton icon="trash-outline" label={c("remove")} onPress={remove}/>} {!own&&<IconButton icon="flag-outline" label={c("report")} onPress={()=>{if(shared.participate())setReport(true)}}/>}</View></View>
    {report&&<Confirm visible title={c("reason")} value={reason} onChange={setReason} onCancel={()=>setReport(false)} onSave={()=>void submitReport()} busy={busy}/>}
    {editing&&<EditorSheet visible initial={post} close={()=>setEditing(false)} submit={async d=>{try{await api.editPost(post.id,d.kind==="post"?"":d.title,d.body);onUpdate({...post,title:d.kind==="post"?"":d.title,body:d.body});setEditing(false);shared.changed()}catch(e){shared.fail(e)}}}/>}
  </View>;
});

function FeedList({shared,mode,author,revision=0,header,active=true}: {shared:Shared;mode:FeedMode;author?:string;revision?:number;header?:React.ReactElement;active?:boolean}) {
  const c=useCommunityCopy();const [posts,setPosts]=useState<FeedPost[]>([]),[more,setMore]=useState(false),[loading,setLoading]=useState(true),[failure,setFailure]=useState(false);
  const generation=useRef(0),pending=useRef(false);const scope=useRef("");const cursor=useRef<FeedPost|undefined>(undefined);const [pulling,setPulling]=useState(false);
  const load=useCallback(async(append=false)=>{if(append&&pending.current)return;const token=++generation.current;pending.current=true;setLoading(true);setFailure(false);try{const page=await api.getFeed(mode,shared.user?.id,author,undefined,append?cursor.current:undefined);if(token!==generation.current)return;setPosts(old=>append?[...old,...page.posts.filter(p=>!old.some(x=>x.id===p.id))]:page.posts);cursor.current=page.posts.at(-1);setMore(page.more)}catch{if(token===generation.current)setFailure(true)}finally{if(token===generation.current){pending.current=false;setLoading(false)}}},[mode,author,shared.user?.id]);
  useEffect(()=>{const key=JSON.stringify([mode,author,shared.user?.id]);if(scope.current!==key){scope.current=key;setPosts([]);cursor.current=undefined;setMore(false);}void load();return()=>{generation.current++;pending.current=false}},[load,revision,mode,author,shared.user?.id]);
  const update=useCallback((value:FeedPost)=>setPosts(old=>old.map(p=>p.id===value.id?value:p)),[]);
  const render=useCallback(({item}:{item:FeedPost})=><PostCard post={item} shared={shared} onDelete={()=>setPosts(old=>old.filter(p=>p.id!==item.id))} onUpdate={update}/>,[shared,update]);
  return <FlatList data={posts} renderItem={render} keyExtractor={p=>p.id} ListHeaderComponent={header} contentContainerStyle={s.list} initialNumToRender={5} maxToRenderPerBatch={5} windowSize={5} updateCellsBatchingPeriod={24} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={pulling} onRefresh={()=>{setPulling(true);void load().finally(()=>setPulling(false))}} tintColor={accent} colors={[accent]}/>} onEndReachedThreshold={0.45} onEndReached={()=>{if(active&&more&&!loading&&!failure)void load(true)}} ListEmptyComponent={<State loading={loading} message={failure?c("error"):c(mode==="following"?"emptyFollowing":"empty")} retry={failure?()=>void load():undefined}/>} ListFooterComponent={posts.length?(loading?<ActivityIndicator color={accent} style={{margin:20}}/>:failure?<State message={c("error")} retry={()=>void load(!!cursor.current)}/>:null):null}/>;
}
export function CommunityHeader({shared,active,revision=0,title,openMe,brand=false}:{
  shared:Pick<Props,"me"|"role"|"user"|"navigate"|"identity">;active:boolean;revision?:number;title:string;brand?:boolean;openMe?:()=>void
}) {
  const c=useCommunityCopy(),[unread,setUnread]=useState(0);
  useEffect(()=>{let alive=true;setUnread(0);if(!shared.me||!active)return;const check=()=>void api.unreadCount(shared.me!.id).then(n=>{if(alive)setUnread(n)}).catch(()=>{});check();const timer=setInterval(check,45000);return()=>{alive=false;clearInterval(timer)}},[shared.me?.id,revision,active]);
  return <View style={s.headingRow}>
      
      {brand?<View style={s.flex}>
        <Image source={require("../../assets/brand-wordmark-pt.png")} accessibilityLabel={title} accessible
          style={{width:"100%",maxWidth:146,aspectRatio:1400/356,tintColor:muted}} resizeMode="contain"/>
      </View>:<Text style={[s.heading,s.flex]} adjustsFontSizeToFit minimumFontScale={.68} numberOfLines={1}>{title}</Text>}
      <IconButton icon="search-outline" label={c("searchPeople")} onPress={()=>shared.navigate({screen:"people"})}/>
      {shared.me&&<View><IconButton icon="notifications-outline" label={c("notifications")} onPress={()=>shared.navigate({screen:"notifications"})}/>{unread>0&&<View style={s.dot}/>}</View>}
      {canManage(shared.role)&&<IconButton icon="shield-checkmark-outline" label={c("moderation")} onPress={()=>shared.navigate({screen:"moderation"})}/>}
      {openMe&&shared.user&&<MotionPressable accessibilityLabel={c("myProfile")} onPress={openMe} style={{padding:4}}><Avatar size={31} uri={shared.identity.avatar} name={shared.identity.name}/></MotionPressable>}
    </View>;
}
function FeedPage({shared,revision,active}: {shared:Shared;revision:number;active:boolean}) {
  const c=useCommunityCopy();const [mode,setMode]=useState<FeedMode>("recent"),[compose,setCompose]=useState(false);
  const start=()=>{if(shared.participate())setCompose(true)};
  const openMe=()=>shared.me?goProfile(shared.navigate,shared.me):shared.participate();
  const toolbar=<View style={s.feedHeader}>
    <CommunityHeader shared={shared} active={active} revision={revision} title={c("title")} openMe={openMe}/>
    <View style={s.tabs}>{(["recent","following","articles"] as FeedMode[]).map(m=><Pressable key={m} accessibilityRole="tab" accessibilityState={{selected:m===mode}} onPress={()=>m==="following"&&!shared.participate()?undefined:setMode(m)} style={[s.tab,m===mode&&s.tabActive]}><Text style={[s.tabText,m===mode&&Feed.activeTab]}>{c(m)}</Text></Pressable>)}</View>
  </View>;
  const header=<View style={{gap:10}}>
    {shared.me?<MotionPressable accessibilityRole="button" accessibilityLabel={c("newPost")} onPress={start} style={[Feed.composer,Feed.composerTop,{minHeight:62,marginBottom:0}]}>
      <Avatar name={shared.identity.name} uri={shared.identity.avatar} size={38}/>
      <Text style={[s.muted,s.flex]}>{c("newPost")}</Text>
      <View style={{height:38,width:38,backgroundColor:accent,borderRadius:12,alignItems:"center",justifyContent:"center"}}><Icon name="pencil" color={card} size={18}/></View>
    </MotionPressable>:<View style={s.join}><Text style={[s.muted,s.flex]}>{c(shared.user?"activateHint":"login")}</Text><Button label={c(shared.user?"activate":"signIn")} onPress={()=>{shared.participate()}}/></View>}
    {mode==="articles"&&shared.articles.length>0&&<View style={s.panel}><Text style={s.sectionTitle}>{c("editorial")}</Text>{shared.articles.map(a=><Pressable key={a.id} onPress={()=>shared.openArticle(a)} style={s.editorial}><Text style={[s.name,s.flex]} numberOfLines={2}>{a.title}</Text><Icon name="chevron-forward" color={accent} size={18}/></Pressable>)}</View>}
  </View>;
  return <View style={s.flex}>{toolbar}<FeedList shared={shared} mode={mode} header={header} revision={revision} active={active}/>{compose&&active&&<EditorSheet visible close={()=>setCompose(false)} submit={async d=>{if(!shared.me)return;try{await api.publishPost(shared.me.id,d);setMode("recent");setCompose(false);shared.changed();ToastAndroid.show(c("published"),ToastAndroid.SHORT)}catch(e){shared.fail(e)}}}/>}</View>;
}
function PostPage({shared,id}: {shared:Shared;id:string}) {
  const c=useCommunityCopy();const [post,setPost]=useState<FeedPost|null>(null),[replies,setReplies]=useState<Reply[]>([]),[more,setMore]=useState(false),[body,setBody]=useState(""),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false);const list=useRef<FlatList<Reply>>(null),request=useRef(0),conversationY=useRef(0);
  const load=useCallback(async()=>{const token=++request.current;setLoading(true);setFailed(false);try{const [p,r]=await Promise.all([api.getFeed("recent",shared.user?.id,undefined,id),api.getReplies(id)]);if(token!==request.current)return;setPost(p.posts[0]||null);setReplies(r);setMore(r.length===30)}catch{if(token===request.current)setFailed(true)}finally{if(token===request.current)setLoading(false)}},[id,shared.user?.id]);
  useEffect(()=>{setPost(null);setReplies([]);void load();return()=>{request.current++}},[load]);
  async function send(){if(!shared.participate()||!shared.me||busy||!body.trim())return;setBusy(true);try{await api.addReply(id,shared.me.id,body);setBody("");await load();shared.changed()}catch(e){shared.fail(e)}finally{setBusy(false)}}
  function remove(r:Reply){Alert.alert(c("remove"),c("deleteReplyConfirm"),[{text:c("cancel"),style:"cancel"},{text:c("remove"),style:"destructive",onPress:()=>void api.deleteReply(r.id).then(()=>{setReplies(old=>old.filter(x=>x.id!==r.id));setPost(p=>p?{...p,reply_count:Math.max(0,p.reply_count-1)}:p);shared.changed()}).catch(shared.fail)}])}
  if(!post)return <View style={s.flex}><Top title={c("post")} back={shared.back}/><State loading={loading} message={c(failed?"error":"notFound")} retry={failed?load:undefined}/></View>;
  return <View style={s.flex}><Top title={c(post.kind)} back={shared.back}/><FlatList ref={list} data={replies} keyExtractor={r=>r.id} keyboardShouldPersistTaps="handled" contentContainerStyle={s.list} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} colors={[accent]}/>} ListHeaderComponent={<><PostCard post={post} shared={shared} full onUpdate={setPost} onDelete={shared.back} onReplies={()=>list.current?.scrollToOffset({offset:Math.max(0,conversationY.current-12),animated:true})}/><View style={s.conversation} onLayout={e=>{conversationY.current=e.nativeEvent.layout.y}}><Icon name="chatbox-outline" color={accent}/><Text style={[s.sectionTitle,s.flex]}>{c("conversation")}</Text><Text style={s.small}>{post.reply_count}</Text></View>{shared.me?<View style={s.replyComposer}><TextInput style={[s.input,s.multiline,{minHeight:76}]} multiline value={body} onChangeText={setBody} maxLength={1800} placeholder={c("replyBody")} placeholderTextColor={muted}/><Button label={c("reply")} icon="send-outline" disabled={!body.trim()||busy} onPress={()=>void send()}/></View>:<Button quiet label={c(shared.user?"activate":"signIn")} onPress={()=>{shared.participate()}}/>}</>} renderItem={({item:r})=><View style={s.reply}><Pressable onPress={()=>r.author&&goProfile(shared.navigate,r.author)}><Avatar size={34} name={r.author?.account?.display_name} uri={r.author?.account?.avatar_url}/></Pressable><View style={s.flex}><Pressable onPress={()=>r.author&&goProfile(shared.navigate,r.author)}><Text style={s.name}>{r.author?.account?.display_name||r.author?.username}</Text></Pressable><Text style={s.body} selectable>{r.body}</Text></View>{(r.author_id===shared.me?.id||canManage(shared.role))&&<IconButton icon="trash-outline" label={c("remove")} onPress={()=>remove(r)}/>}</View>} ListFooterComponent={more?<Button quiet label={c("more")} onPress={()=>{void api.getReplies(id,replies.at(-1)).then(r=>{setReplies(o=>[...o,...r]);setMore(r.length===30)}).catch(shared.fail)}}/>:null}/></View>;
}
function ProfilePage({shared,username,revision}: {shared:Shared;username:string;revision:number}) {
  const c=useCommunityCopy();const [person,setPerson]=useState<PublicProfile|null>(null),[stats,setStats]=useState({followers:0,following:0,followed:false}),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false),[busy,setBusy]=useState(false),[mode,setMode]=useState<"followers"|"following"|null>(null),[people,setPeople]=useState<PublicProfile[]>([]),[more,setMore]=useState(false);
  useEffect(()=>{let active=true;setLoading(true);setFailed(false);setPerson(null);setMode(null);void api.getProfile(username).then(async p=>{if(!active)return;setPerson(p);if(p){const st=await api.profileStats(p.id,shared.user?.id);if(active)setStats(st)}}).catch(()=>{if(active)setFailed(true)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[username,shared.user?.id,revision]);
  useEffect(()=>{let active=true;setPeople([]);setMore(false);if(person&&mode)void api.followList(person.id,mode).then(p=>{if(active){setPeople(p);setMore(p.length===30)}}).catch(shared.fail);return()=>{active=false}},[person?.id,mode]);
  if(!person||loading)return <View style={s.flex}><Top title={c("publicProfile")} back={shared.back}/><State loading={loading} message={c(failed?"error":"notFound")}/></View>;
  const own=person.id===shared.me?.id;
  const header=<View style={s.profile}>
    <View style={s.profileMain}><Avatar size={82} uri={person.account?.avatar_url} name={person.account?.display_name}/>{own?<Button quiet icon="pencil-outline" label={c("editProfile")} onPress={()=>shared.navigate({screen:"edit"})}/>:<Button label={c(stats.followed?"unfollow":"follow")} quiet={stats.followed} disabled={busy} onPress={()=>{if(!shared.participate()||!shared.me)return;setBusy(true);void api.toggleFollow(shared.me.id,person.id,stats.followed).then(()=>setStats(o=>({...o,followed:!o.followed,followers:Math.max(0,o.followers+(o.followed?-1:1))}))).catch(shared.fail).finally(()=>setBusy(false))}}/>}</View>
    <Text style={s.profileName}>{person.account?.display_name||person.username}</Text><Text style={s.muted}>@{person.username}</Text>{person.typing?<Text style={s.typing}>{person.typing}</Text>:null}{person.bio?<Text style={s.body}>{person.bio}</Text>:null}
    <View style={s.stats}>{(["followers","following"] as const).map(m=><Pressable key={m} onPress={()=>setMode(old=>old===m?null:m)} style={s.stat}><Text style={s.statNumber}>{stats[m]}</Text><Text style={s.small}>{c(m)}</Text></Pressable>)}</View>
    {mode&&<View>{people.map(p=><Person key={p.id} person={p} onPress={()=>goProfile(shared.navigate,p)}/>)}{!people.length&&<Text style={s.muted}>{c("noPeople")}</Text>}{more&&<Button quiet label={c("more")} onPress={()=>void api.followList(person.id,mode,people.at(-1)?.id).then(p=>{setPeople(o=>[...o,...p]);setMore(p.length===30)}).catch(shared.fail)}/>}</View>}
  </View>;
  return <View style={s.flex}><Top title={c("publicProfile")} back={shared.back}/><FeedList shared={shared} mode="recent" author={person.id} header={header} revision={revision}/></View>;
}
function EditProfile({shared}: {shared:Shared}) {
  const c=useCommunityCopy(),{t}=useLocale();const [name,setName]=useState(shared.identity.name),[username,setUsername]=useState(shared.me?.username||""),[bio,setBio]=useState(shared.me?.bio||""),[typing,setTyping]=useState(shared.me?.typing||""),[busy,setBusy]=useState(false);
  useEffect(()=>{setName(shared.identity.name)},[shared.identity.name]);
  useEffect(()=>{setUsername(shared.me?.username||"");setBio(shared.me?.bio||"");setTyping(shared.me?.typing||"")},[shared.me?.id,shared.me?.username]);
  async function save(){if(!shared.user||busy||!name.trim()||!/^[a-z0-9_]{3,24}$/.test(username))return;setBusy(true);try{await api.saveProfile(shared.user.id,username,bio,typing,!!shared.me);await shared.reloadProfile();if(name.trim()!==shared.identity.name)await shared.onSaveName(name.trim());shared.changed();shared.navigate({screen:"profile",username})}catch(e){shared.fail(e)}finally{setBusy(false)}}
  if(!shared.user)return <View style={s.flex}><Top back={shared.back} title={c("editProfile")}/><State message={c("login")}/></View>;
  if(!shared.profileReady)return <View style={s.flex}><Top back={shared.back} title={c("editProfile")}/><State message={c("load")} retry={()=>void shared.reloadProfile()}/></View>;
  return <View style={s.flex}><Top title={c(shared.me?"editProfile":"activate")} back={shared.back}/><ScrollView contentContainerStyle={s.list} keyboardShouldPersistTaps="handled"><View style={s.panel}><View style={s.profileMain}><Pressable onPress={()=>void shared.onChangePhoto()} disabled={shared.uploadingPhoto} style={s.avatarEdit}><Avatar size={82} uri={shared.identity.avatar} name={shared.identity.name}/><View style={s.editBadge}>{shared.uploadingPhoto?<ActivityIndicator color={card} size="small"/>:<Icon name="pencil" size={14} color={card}/>}</View></Pressable><View style={s.flex}><Text style={s.name}>{t("account.changePhoto")}</Text><Text style={s.small}>{t("account.photoHint")}</Text></View></View><Field label={t("account.displayName")} value={name} change={setName} maxLength={80}/><Field label={c("username")} value={username} change={v=>setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g,""))} maxLength={24} placeholder="@usuario"/><Text style={s.small}>{c("usernameHint")}</Text><Field label={c("typing")} value={typing} change={setTyping} maxLength={80} placeholder="E7 · ILE · VLEF"/><Field label={c("bio")} value={bio} change={setBio} maxLength={500} multiline/><Text style={s.small}>{c("accountHint")}</Text><Button label={c("save")} disabled={busy||!name.trim()||!/^[a-z0-9_]{3,24}$/.test(username)||shared.uploadingPhoto} onPress={()=>void save()}/></View>
    {shared.me&&<Pressable style={s.danger} onPress={()=>Alert.alert(c("deleteProfile"),c("deleteProfileConfirm"),[{text:c("cancel"),style:"cancel"},{text:c("remove"),style:"destructive",onPress:()=>void api.deleteProfile(shared.me!.id).then(async()=>{await shared.reloadProfile();shared.changed();shared.navigate({screen:"feed"})}).catch(shared.fail)}])}><Text style={s.activeText}>{c("deleteProfile")}</Text></Pressable>}
  </ScrollView></View>;
}
function PeoplePage({shared}: {shared:Shared}) {
  const c=useCommunityCopy();const [query,setQuery]=useState(""),[people,setPeople]=useState<PublicProfile[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
  useEffect(()=>{let active=true;setLoading(true);setFailed(false);const timer=setTimeout(()=>void api.discoverProfiles(query.replace(/^@/,"")).then(p=>{if(active)setPeople(p)}).catch(()=>{if(active)setFailed(true)}).finally(()=>{if(active)setLoading(false)}),query?220:0);return()=>{active=false;clearTimeout(timer)}},[query]);
  return <View style={s.flex}><Top title={c("people")} back={shared.back}/><View style={s.search}><Icon name="search-outline"/><TextInput style={[s.flex,s.body]} placeholder={c("searchPeople")} placeholderTextColor={muted} value={query} onChangeText={setQuery} maxLength={25} autoCapitalize="none"/></View><FlatList data={people} keyExtractor={p=>p.id} contentContainerStyle={s.list} renderItem={({item})=><Person person={item} onPress={()=>goProfile(shared.navigate,item)}/>} ListEmptyComponent={<State loading={loading} message={c(failed?"error":"noPeople")}/>}/></View>;
}
function Notifications({shared}: {shared:Shared}) {
  const c=useCommunityCopy();const [items,setItems]=useState<Notification[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
  async function load(){if(!shared.me)return;setLoading(true);try{setItems(await api.getNotifications(shared.me.id));setFailed(false)}catch{setFailed(true)}finally{setLoading(false)}}
  useEffect(()=>{void load()},[shared.me?.id]);
  return <View style={s.flex}><Top title={c("notifications")} back={shared.back}><IconButton icon="checkmark-done" label={c("markRead")} onPress={()=>{if(shared.me)void api.markNotifications(shared.me.id).then(()=>{void load();shared.changed()}).catch(shared.fail)}}/></Top><FlatList contentContainerStyle={s.list} data={items} keyExtractor={n=>n.id} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} colors={[accent]}/>} renderItem={({item:n})=><Pressable onPress={()=>n.post_id?shared.navigate({screen:"post",id:n.post_id}):n.actor&&goProfile(shared.navigate,n.actor)} style={[s.person,!n.read_at&&{backgroundColor:tint,borderRadius:10}]}><Avatar uri={n.actor?.account?.avatar_url} name={n.actor?.account?.display_name}/><Text style={[s.body,s.flex]}><Text style={s.name}>{n.actor?.account?.display_name||n.actor?.username}</Text> {c(n.kind==="follow"?"followedYou":n.kind==="like"?"likedPost":"repliedPost")}</Text><Icon name="chevron-forward" size={16}/></Pressable>} ListEmptyComponent={<State loading={loading} message={c(failed?"error":"noNotifications")} retry={failed?load:undefined}/>}/></View>;
}
function Moderation({shared}: {shared:Shared}) {
  const c=useCommunityCopy();const [reports,setReports]=useState<Report[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
  async function load(){if(!canManage(shared.role))return;setLoading(true);try{setReports(await api.getReports());setFailed(false)}catch{setFailed(true)}finally{setLoading(false)}}
  useEffect(()=>{void load()},[shared.role]);
  return <View style={s.flex}><Top title={c("moderation")} back={shared.back}/>{canManage(shared.role)?<FlatList data={reports} keyExtractor={r=>r.id} contentContainerStyle={s.list} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} colors={[accent]}/>} ListEmptyComponent={<State loading={loading} message={c(failed?"error":"noReports")} retry={failed?load:undefined}/>} renderItem={({item:r})=><View style={s.panel}><Pressable onPress={()=>shared.navigate({screen:"post",id:r.post_id})}><Text style={s.name} numberOfLines={2}>{r.post?.title||r.post?.body||r.post_id}</Text></Pressable><Text style={s.body}>{r.reason}</Text><Text style={s.small}>@{r.reporter?.username}</Text><Button quiet label={c("resolve")} onPress={()=>void api.resolveReport(r.id).then(load).catch(shared.fail)}/><Button quiet label={c("remove")} onPress={()=>Alert.alert(c("remove"),c("deleteConfirm"),[{text:c("cancel"),style:"cancel"},{text:c("remove"),style:"destructive",onPress:()=>void api.deletePost(r.post_id).then(()=>{void load();shared.changed()}).catch(shared.fail)}])}/></View>}/>:<State message={c("permission")}/>}</View>;
}
export default function CommunityPane(props:Props) {
  const c=useCommunityCopy();const [revision,setRevision]=useState(0);
  const participate=useCallback(()=>{if(!props.user){props.onLogin();return false}if(!props.profileReady){void props.reloadProfile();return false;}if(!props.me){props.navigate({screen:"edit"});return false}return true},[props.user,props.me,props.profileReady,props.onLogin,props.navigate,props.reloadProfile]);
  const fail=useCallback((error:unknown)=>{const kind=api.errorKind(error);Alert.alert(c(kind==="generic"?"error":kind))},[c]);
  const changed=useCallback(()=>setRevision(n=>n+1),[]);
  const shared:Shared=useMemo(()=>({...props,participate,fail,changed}),[props,participate,fail,changed]);
  const r=props.route;
  return <View style={s.flex}><View style={r.screen==="feed"?s.flex:{display:"none"}}><FeedPage shared={shared} revision={revision} active={props.active&&r.screen==="feed"}/></View>{r.screen!=="feed"&&<ScreenTransition transitionKey={JSON.stringify(r)}>
      {r.screen==="post"?<PostPage key={r.id} shared={shared} id={r.id}/>:r.screen==="profile"?<ProfilePage key={r.username} shared={shared} username={r.username} revision={revision}/>:r.screen==="edit"?<EditProfile shared={shared}/>:r.screen==="people"?<PeoplePage shared={shared}/>:r.screen==="notifications"?<Notifications shared={shared}/>:<Moderation shared={shared}/>}
    </ScreenTransition>}</View>;
}

const s=StyleSheet.create({
  flex:{flex:1,minWidth:0}, row:{flexDirection:"row",alignItems:"center",gap:9},
  list:{paddingHorizontal:14,paddingTop:5,paddingBottom:32,gap:7},
  iconBtn:{...Feed.topButtonInner,flex:0,width:38,height:40,overflow:"hidden"},
  avatar:{backgroundColor:tint,alignItems:"center",justifyContent:"center",overflow:"hidden",flexShrink:0},avatarLetter:{fontWeight:"700",color:accent},
  state:{paddingVertical:32,paddingHorizontal:12,alignItems:"center",gap:13},muted:{fontSize:13,color:muted,lineHeight:19},small:{fontSize:11,color:muted},tiny:{fontSize:10,color:muted},
  name:Feed.name,body:{fontSize:14,lineHeight:21,color:ink},
  button:{minHeight:40,paddingHorizontal:14,paddingVertical:10,backgroundColor:accent,borderRadius:9,alignItems:"center",justifyContent:"center",flexDirection:"row",gap:7},
  buttonText:{fontSize:13,fontWeight:"700",color:card},quiet:{backgroundColor:card,borderWidth:1,borderColor:line},quietText:{color:accent},disabled:{opacity:.5},activeText:{fontWeight:"700",color:accent},
  subHeader:{paddingHorizontal:12,height:56,flexDirection:"row",alignItems:"center",gap:8,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:line},subTitle:{fontWeight:"700",fontSize:19,color:ink,flex:1},
  feedHeader:{backgroundColor:paper},headingRow:{...Feed.top,gap:6,paddingHorizontal:14},
  heading:{...typography.screenTitle,color:ink},
  tabs:Feed.tabs,tab:{height:44,justifyContent:"center",paddingHorizontal:2},tabActive:{},tabText:Feed.tab,
  dot:{position:"absolute",top:4,right:6,width:8,height:8,borderRadius:4,backgroundColor:accent,borderWidth:1,borderColor:paper},
  composer:{flexDirection:"row",alignItems:"center",gap:12,backgroundColor:card,padding:14,borderRadius:12,borderWidth:1,borderColor:line},composeTypes:{flexDirection:"row",gap:12,marginTop:6},join:{backgroundColor:card,marginHorizontal:0,borderRadius:10,padding:14,borderWidth:1,borderColor:line,flexDirection:"row",alignItems:"center",gap:10},
  fab:{position:"absolute",right:19,bottom:17,width:53,height:53,borderRadius:27,backgroundColor:accent,alignItems:"center",justifyContent:"center",elevation:3},
  post:{...Feed.post,paddingBottom:7,gap:11},postHeader:{flexDirection:"row",alignItems:"center",gap:8},meta:{alignItems:"flex-end",gap:4},
  postTitle:{fontWeight:"600",fontSize:20,color:ink,lineHeight:28},read:{flexDirection:"row",alignItems:"center",gap:7},
  actions:{borderTopWidth:StyleSheet.hairlineWidth,borderColor:line,flexDirection:"row",justifyContent:"space-between",alignItems:"center",paddingTop:4},actionsGroup:{flexDirection:"row",alignItems:"center",gap:3},action:{minHeight:42,minWidth:39,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5},
  poll:{gap:8},vote:{position:"relative",overflow:"hidden",flexDirection:"row",alignItems:"center",gap:8,borderWidth:1,borderColor:line,borderRadius:8,minHeight:44,padding:10},voteSelected:{borderColor:accent},voteBar:{position:"absolute",top:0,bottom:0,left:0,backgroundColor:tint},
  articleHeading:{fontWeight:"600",fontSize:20,color:ink},quote:{borderLeftWidth:2,borderLeftColor:accent,paddingLeft:12},
  overlay:{flex:1,justifyContent:"flex-end"},scrim:{position:"absolute",top:0,right:0,bottom:0,left:0,backgroundColor:"#352c2577"},sheet:{maxHeight:"90%",backgroundColor:paper,borderTopLeftRadius:23,borderTopRightRadius:23,paddingTop:8,paddingBottom:14},handle:{width:34,height:4,borderRadius:2,backgroundColor:line,alignSelf:"center"},sheetHeading:{flexDirection:"row",alignItems:"center",paddingHorizontal:18,paddingVertical:8},sheetBody:{padding:16,gap:13,paddingBottom:26},
  typeRow:{flexDirection:"row",gap:8},typeButton:{flex:1,alignItems:"center",gap:6,paddingVertical:12,borderRadius:9,borderWidth:1,borderColor:line},typeActive:{backgroundColor:tint,borderColor:accent},
  input:{minHeight:45,borderWidth:1,borderColor:line,borderRadius:9,backgroundColor:"#fffdf8",paddingHorizontal:12,paddingVertical:10,fontSize:15,color:ink},multiline:{minHeight:100,lineHeight:22},field:{gap:6},label:{color:ink,fontSize:13,fontWeight:"600"},
  sectionTitle:{fontWeight:"600",fontSize:17,color:ink},conversation:{flexDirection:"row",gap:9,alignItems:"center",marginTop:9,borderTopWidth:1,borderColor:line,paddingTop:16,paddingBottom:10},replyComposer:{gap:9},reply:{flexDirection:"row",alignItems:"flex-start",gap:9,paddingVertical:12,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:line},
  profile:{backgroundColor:card,borderRadius:24,padding:18,gap:9},profileMain:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:13},profileName:{fontWeight:"600",fontSize:26,color:ink},typing:{fontSize:12,fontWeight:"600",color:accent,alignSelf:"flex-start",backgroundColor:tint,borderRadius:6,paddingHorizontal:9,paddingVertical:5},stats:{flexDirection:"row",gap:23,marginTop:7,paddingTop:12,borderTopWidth:StyleSheet.hairlineWidth,borderColor:line},stat:{gap:4},statNumber:{fontSize:16,fontWeight:"700",color:ink},
  person:{flexDirection:"row",alignItems:"center",gap:11,paddingVertical:11,paddingHorizontal:8,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:line},search:{flexDirection:"row",alignItems:"center",gap:9,borderWidth:1,borderColor:line,backgroundColor:card,margin:14,borderRadius:10,paddingHorizontal:13,minHeight:48},
  panel:{backgroundColor:card,borderRadius:10,padding:16,gap:10,borderWidth:1,borderColor:line,marginHorizontal:0},editorial:{flexDirection:"row",alignItems:"center",gap:10,borderTopWidth:StyleSheet.hairlineWidth,borderColor:line,paddingTop:9},avatarEdit:{position:"relative"},editBadge:{position:"absolute",right:0,bottom:0,width:29,height:29,borderRadius:15,backgroundColor:accent,borderWidth:2,borderColor:card,alignItems:"center",justifyContent:"center"},danger:{alignItems:"center",paddingVertical:13},
});
