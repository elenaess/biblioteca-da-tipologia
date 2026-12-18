import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { TOPICS, SCHOOLS, prioritizeBooksByLocale, topicLabelLocalized, type Book } from "../../../packages/domain/src";
import { getReadingOrder } from "../../../packages/domain/src/reading-order";
import { Text, TextInput } from "./Typography";
import { useLocale } from "./i18n/LocaleProvider";
import { useCatalogueSearch } from "./native-core";
import { palette, typography } from "./theme";
import AppIcon from "./AppIcon";
import BookCover from "./BookCover";

const colors=["#78513e","#566049","#9b6749","#454b3b","#875041","#75674e"];
const rowKey=(b:Book)=>b.id;
const columnStyle={gap:14};
const ripple={color:"#91473219",foreground:true};
const initial=6;
const Tile=memo(function Tile({book,open,compact=false}:{book:Book;open:(b:Book)=>void;compact?:boolean}) {
  const {locale,t}=useLocale();
  return <Pressable style={compact?s.railTile:s.tile} onPress={()=>open(book)} android_ripple={ripple}
    accessibilityRole="button" accessibilityLabel={book.title}>
    <BookCover book={book} fallbackColor={colors[book.title.charCodeAt(0)%colors.length]||colors[0]}
      fallback={<View style={s.fallback}><Text style={s.fallbackTitle} numberOfLines={5}>{book.title}</Text><Text style={s.fallbackAuthor} numberOfLines={2}>{book.authors.join(" · ")}</Text></View>}/>
    {!compact&&<Text numberOfLines={1} style={s.topic}>{topicLabelLocalized(book.topics[0],locale)}</Text>}
    <Text numberOfLines={2} style={compact?s.railTitle:s.title}>{book.title}</Text>
    {!compact&&<Text numberOfLines={1} style={s.author}>{book.authors.join(", ")||t("common.authorPending")}</Text>}
  </Pressable>;
});
function Chip({label,selected,onPress}:{label:string;selected:boolean;onPress:()=>void}) {
  return <Pressable accessibilityRole="button" accessibilityState={{selected}} android_ripple={ripple} onPress={onPress} style={[s.chip,selected&&s.chipSelected]}><Text style={[s.chipText,selected&&s.chipTextSelected]}>{label}</Text></Pressable>;
}
export default memo(function LibraryPane({books,refreshing,error,load,open}:{books:Book[];refreshing:boolean;error:string;load:()=>void;open:(b:Book)=>void}) {
  const {locale,t}=useLocale();
  const list=useRef<FlatList<Book>>(null);
  const scrollStart=()=>list.current?.scrollToOffset({offset:0,animated:false});
  const [query,setQuery]=useState(""),[topic,setTopic]=useState(""),[school,setSchool]=useState("");
  const {books:matches}=useCatalogueSearch(books,query,topic,school);
  const visible=useMemo(()=>prioritizeBooksByLocale(matches,locale),[matches,locale]);
  const rails=useMemo(()=>query.trim()?[]:(topic?TOPICS.filter(x=>x.id===topic):TOPICS).map(x=>({...x,steps:getReadingOrder(books,x.id,locale)})).filter(x=>x.steps.length),[books,topic,locale,query]);
  const renderItem=useCallback(({item}:{item:Book})=><Tile book={item} open={open}/>,[open]);
  // Controls stay outside the virtualized list; changing a filter never remounts a text input,
  // and the first tap is accepted even with the keyboard open.
  return <View style={s.screen}>
    <View style={s.controls}>
      <View style={s.search}>
        <AppIcon name="search-outline" size={21} color={palette.muted}/>
        <TextInput value={query} onChangeText={value=>{setQuery(value);scrollStart();}} style={s.searchInput} placeholder={t("library.searchPlaceholder")}
          placeholderTextColor={palette.muted} accessibilityLabel={t("library.searchLabel")} returnKeyType="search" selectionColor="#c8a28e"/>
        {query.length>0&&<Pressable accessibilityLabel={locale==="pt"?"Limpar busca":locale==="es"?"Borrar búsqueda":"Clear search"} android_ripple={ripple} onPress={()=>{setQuery("");scrollStart();}} style={s.clear}><AppIcon name="close-circle" size={19} color={palette.muted}/></Pressable>}
      </View>
      <ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        {[{id:"",label:t("library.allTopics")},...TOPICS].map(item=><Chip key={item.id} label={item.id?topicLabelLocalized(item.id,locale):item.label}
          selected={topic===item.id} onPress={()=>{if(topic!==item.id){setTopic(item.id);setSchool("");scrollStart();}}}/>)}
      </ScrollView>
      {topic==="socionics"&&<ScrollView horizontal keyboardShouldPersistTaps="always" showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
        {["",...SCHOOLS].map(item=><Chip key={item} label={item||t("mobile.allSchools")} selected={school===item} onPress={()=>{setSchool(item);scrollStart();}}/>)}
      </ScrollView>}
      <View style={s.countRow}><Text style={s.section}>{t("library.explore")}</Text><Text style={s.count}>{visible.length} {visible.length===1?t("library.bookOne"):t("library.bookMany")}</Text></View>
      {!!error&&<Text style={s.error}>{error}</Text>}
    </View>
    <FlatList ref={list} data={visible} renderItem={renderItem} keyExtractor={rowKey} numColumns={2} columnWrapperStyle={columnStyle}
      contentContainerStyle={s.list} initialNumToRender={initial} maxToRenderPerBatch={4} updateCellsBatchingPeriod={24} windowSize={5}
      keyboardShouldPersistTaps="always" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} colors={[palette.accent]}/>}
      ListEmptyComponent={!refreshing?<Text style={s.empty}>{t("mobile.noBooks")}</Text>:null}
      ListFooterComponent={rails.length?<View style={s.rails}><Text style={s.section}>{locale==="pt"?"Ordem de leitura":locale==="es"?"Orden de lectura":"Reading order"}</Text>
        {rails.map(rail=><View key={rail.id} style={{gap:8}}><Text style={s.topic}>{topicLabelLocalized(rail.id,locale)}</Text>
          <FlatList horizontal data={rail.steps} keyExtractor={step=>step.book.id} showsHorizontalScrollIndicator={false}
            initialNumToRender={4} maxToRenderPerBatch={3} windowSize={3} keyboardShouldPersistTaps="always" contentContainerStyle={{gap:12}}
            renderItem={({item})=><Tile book={item.book} compact open={open}/>}/></View>)}</View>:null}/>
  </View>;
});
const s=StyleSheet.create({
  screen:{flex:1,backgroundColor:palette.background},controls:{paddingHorizontal:16,paddingTop:8,paddingBottom:5,gap:9},
  search:{minHeight:46,backgroundColor:palette.surface,borderColor:palette.border,borderWidth:1,borderRadius:12,flexDirection:"row",alignItems:"center",paddingLeft:13,paddingRight:5,gap:9},
  searchInput:{flex:1,minWidth:0,minHeight:44,color:palette.ink,fontSize:14,paddingVertical:8},
  clear:{width:39,height:42,alignItems:"center",justifyContent:"center"},
  chips:{gap:7,alignItems:"center",paddingVertical:2},chip:{minHeight:42,paddingHorizontal:13,justifyContent:"center",borderRadius:20,backgroundColor:palette.surface,borderWidth:1,borderColor:palette.border,overflow:"hidden"},
  chipSelected:{backgroundColor:palette.accent,borderColor:palette.accent},chipText:{fontSize:12,fontWeight:"600",color:palette.muted},chipTextSelected:{color:palette.white},
  countRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingTop:3},section:{...typography.section,color:palette.ink},count:{...typography.meta,color:palette.muted},
  list:{paddingHorizontal:16,paddingTop:8,paddingBottom:24},tile:{flex:1,maxWidth:"48.5%",marginBottom:16,borderRadius:8,overflow:"hidden"},railTile:{width:108,borderRadius:8,overflow:"hidden"},
  topic:{fontSize:10,fontWeight:"600",color:palette.muted,marginTop:8,marginBottom:2},title:{fontSize:14,fontWeight:"700",lineHeight:20,minHeight:40,color:palette.ink},author:{fontSize:12,lineHeight:18,color:palette.muted,marginTop:3},
  railTitle:{fontSize:12,lineHeight:17,color:palette.ink,fontWeight:"600",marginTop:5},rails:{paddingVertical:10,gap:15},empty:{textAlign:"center",paddingVertical:48,color:palette.muted},error:{fontSize:12,color:palette.accent},
  fallback:{flex:1,padding:12,justifyContent:"space-between"},fallbackTitle:{fontSize:17,fontWeight:"700",color:"#fffaf3"},fallbackAuthor:{fontSize:11,color:"#fffaf3"},
});
