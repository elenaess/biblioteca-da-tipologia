import React, { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import TabIcon from "./TabIcon";
import { Text } from "./Typography";
import { palette } from "./theme";

type NavTab = { id: string; label: string };
/** Fixed Android tab bar. No moving overlay, extra layout pass or animation gating selection. */
export default memo(function BottomNav({tabs,selected,onSelect}:{tabs:NavTab[];selected:string;onSelect:(id:string)=>void}) {
  return <View style={styles.row}>
    {tabs.map(tab=>{
      const active=selected===tab.id;
      return <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{selected:active}}
        android_ripple={{color:"#91473219",foreground:true}} onPress={()=>onSelect(tab.id)} style={styles.item}>
        <View style={[styles.icon,active&&styles.activeIcon]}><TabIcon tab={tab.id} active={active}/></View>
        <Text numberOfLines={1} style={[styles.label,active&&styles.active]}>{tab.label}</Text>
      </Pressable>;
    })}
  </View>;
});
const styles=StyleSheet.create({
  row:{flexDirection:"row",backgroundColor:palette.surface,borderTopColor:palette.border,borderTopWidth:StyleSheet.hairlineWidth,paddingTop:5,paddingBottom:5},
  item:{flex:1,minHeight:54,alignItems:"center",justifyContent:"center",gap:3,overflow:"hidden"},
  icon:{width:52,height:29,borderRadius:16,alignItems:"center",justifyContent:"center"},
  activeIcon:{backgroundColor:palette.selected},
  label:{fontSize:11,color:palette.muted,fontWeight:"600"},
  active:{color:palette.accent,fontWeight:"700"},
});
