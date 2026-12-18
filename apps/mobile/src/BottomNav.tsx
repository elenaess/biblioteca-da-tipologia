import {Orb} from "./Serafina";
import React,{memo,useRef,useEffect} from "react";
import {Animated,Easing,useWindowDimensions,Pressable,StyleSheet,Text,View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import {colors,radii,motion} from "./theme";
import TabIcon from "./TabIcon";
import {useReducedMotion} from "./Motion";
type Tab={id:string;label:string};
const Item=memo(function Item({id,label,focused,select}:{id:string;label:string;focused:boolean;select:(id:string)=>void}){
 const scale=useRef(new Animated.Value(1)).current,reduced=useReducedMotion();
 function spring(toValue:number){if(!reduced)Animated.spring(scale,{...motion.spring,toValue,useNativeDriver:true,isInteraction:false}).start()}
 return <Pressable style={styles.item} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected:focused}}
 onPress={()=>select(id)} onPressIn={()=>spring(.98)} onPressOut={()=>spring(1)}>
 <Animated.View style={[styles.itemInner,{transform:[{scale}]}]}>
 {id==="serafina"?<Orb/>:<><View style={styles.iconWrap}><TabIcon tab={id} active={focused}/></View>
 <Text numberOfLines={1} style={[styles.label,{color:focused?colors.textSoft:colors.faint}]} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text></>}
 </Animated.View></Pressable>;
});
export default memo(function BottomNav({tabs,selected,onSelect}:{tabs:Tab[];selected:string;onSelect:(id:string)=>void}){
 const insets=useSafeAreaInsets(),reduced=useReducedMotion();
 const cell=(useWindowDimensions().width-28-2*StyleSheet.hairlineWidth)/tabs.length;
 const index=Math.max(0,tabs.findIndex(t=>t.id===selected));
 const position=useRef(new Animated.Value(index)).current;
 useEffect(()=>{
   if(reduced){position.setValue(index);return}
   const move=Animated.timing(position,{toValue:index,duration:215,easing:Easing.out(Easing.cubic),useNativeDriver:true,isInteraction:false});
   move.start();return ()=>move.stop();
 },[index,reduced,position]);
 return <View style={[styles.root,{paddingBottom:Math.max(insets.bottom,8),backgroundColor:colors.bg}]}>
 <View style={[styles.bar,{backgroundColor:colors.panel,borderColor:"rgba(72,48,31,.10)"}]}>
 <Animated.View pointerEvents="none" style={[styles.iconWrapFocused,{position:"absolute",left:6,height:54,width:cell-4,transform:[{translateX:Animated.multiply(position,cell)}]}]}/>
 {tabs.map(t=><Item key={t.id} {...t} focused={selected===t.id} select={onSelect}/>)}
 </View></View>;
});
const styles =
  StyleSheet.create({
    root: {
      paddingHorizontal:
        10,
      paddingTop: 6,
    },

    bar: {
      minHeight: 68,
      flexDirection:
        'row',
      alignItems:
        'center',
      borderWidth:
        StyleSheet.hairlineWidth,
      borderRadius: 20,
      paddingHorizontal: 4,
      paddingVertical: 5,
      shadowColor:
        colors.black,
      shadowOpacity: 0.18,
      shadowRadius: 20,
      shadowOffset: {
        width: 0,
        height: 12,
      },
      elevation: 8,
    },

    item: {
      flex: 1,
      minWidth: 0,
      height: 58,
    },

    itemInner: {
      flex: 1,
      alignItems:
        'center',
      justifyContent:
        'center',
      gap: 3,
    },

    iconWrap: {
      width: 36,
      height: 30,
      alignItems:
        'center',
      justifyContent:
        'center',
      borderRadius:
        radii.pill,
    },

    iconWrapFocused: {
    borderRadius: 16,
    overflow: 'hidden',
      backgroundColor:
        'rgba(146,73,49,0.11)',
    },

    label: {
      fontSize: 9,
      fontWeight:
        '600',
    },
  });

