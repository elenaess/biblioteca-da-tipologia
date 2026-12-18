import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, type PressableProps } from "react-native";

const ReducedMotion = createContext(false);
export function useReducedMotion() { return useContext(ReducedMotion); }
export function MotionProvider({children}:{children:React.ReactNode}) {
  const [reduced,setReduced]=useState(false);
  useEffect(()=>{
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const sub=AccessibilityInfo.addEventListener("reduceMotionChanged",setReduced);
    return ()=>sub.remove();
  },[]);
  return <ReducedMotion.Provider value={reduced}>{children}</ReducedMotion.Provider>;
}

/** Native feedback; no JS animation or state update per press, no staggered mounting. */
export function MotionPressable({style,android_ripple,entryDelay:_entryDelay,...props}:PressableProps&{entryDelay?:number}) {
  return <Pressable {...props} android_ripple={android_ripple??{color:"#91473219",foreground:true}}
    style={Platform.OS==="android"?style:state=>[typeof style==="function"?style(state):style,state.pressed&&{opacity:.75}]}/>;
}

/** Only for detail screens. Main tabs switch directly without a fade or delay. */
export function ScreenTransition({transitionKey,children}:{transitionKey:string;children:React.ReactNode}) {
  const reduced=useReducedMotion();
  const progress=useRef(new Animated.Value(1)).current;
  useEffect(()=>{
    if(reduced){progress.setValue(1);return;}
    progress.setValue(0);
    const animation=Animated.timing(progress,{toValue:1,duration:105,easing:Easing.out(Easing.cubic),useNativeDriver:true,isInteraction:false});
    animation.start(); return ()=>animation.stop();
  },[transitionKey,reduced,progress]);
  return <Animated.View style={{flex:1,opacity:progress.interpolate({inputRange:[0,1],outputRange:[.96,1]}),transform:[{translateX:progress.interpolate({inputRange:[0,1],outputRange:[5,0]})}]}}>{children}</Animated.View>;
}
