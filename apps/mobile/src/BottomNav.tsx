import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import TabIcon from "./TabIcon";
import { useReducedMotion } from "./Motion";

type NavTab = { id: string; label: string };
const HEIGHT = 56;

export default function BottomNav({ tabs, selected, onSelect }: {
  tabs: NavTab[]; selected: string; onSelect: (id: string) => void;
}) {
  const reduced = useReducedMotion();
  const index = Math.max(0, tabs.findIndex(tab => tab.id === selected));
  const position = useRef(new Animated.Value(index)).current;
  const [rowWidth, setRowWidth] = useState(0);
  const itemWidth = rowWidth / tabs.length;
  useEffect(() => {
    position.stopAnimation();
    if (reduced) { position.setValue(index); return; }
    const animation = Animated.timing(position, {
      toValue: index, duration: 210, easing: Easing.out(Easing.cubic),
      useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [index, position, reduced]);

  return (
    <View style={styles.shell}>
      <View style={styles.row} onLayout={event => setRowWidth(event.nativeEvent.layout.width)}>
        {itemWidth > 4 && (
          <Animated.View pointerEvents="none" style={{
            position: "absolute", top: 0, left: 2, width: itemWidth - 4, height: HEIGHT,
            transform: [{ translateX: Animated.multiply(position, itemWidth) }],
          }}>
            {/* SVG guarantees a smooth pill even on Android renderers which
                clip backgroundColor/borderRadius differently. */}
            <Svg width={itemWidth - 4} height={HEIGHT}>
              <Rect width={itemWidth - 4} height={HEIGHT} rx={Math.min(HEIGHT / 2, (itemWidth - 4) / 2)} fill="#efe1d2"/>
            </Svg>
          </Animated.View>
        )}
        {tabs.map(tab => {
          const active = selected === tab.id;
          return <Pressable key={tab.id} accessibilityRole="tab" accessibilityState={{ selected: active }}
            onPress={() => onSelect(tab.id)} style={styles.item}>
            <TabIcon tab={tab.id} active={active}/>
            <Text numberOfLines={1} style={[styles.label, active && styles.active]}>{tab.label}</Text>
          </Pressable>;
        })}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  shell: {
    marginHorizontal: 12, marginBottom: 8, padding: 5, borderRadius: 29,
    backgroundColor: "#fffaf2", borderColor: "#e3d8c8", borderWidth: 1,
    elevation: 3, shadowColor: "#392b23", shadowOpacity: 0.08, shadowRadius: 8,
  },
  row: { flexDirection: "row", alignItems: "center", height: HEIGHT },
  item: { flex: 1, alignItems: "center", justifyContent: "center", height: HEIGHT, gap: 5 },
  label: { fontWeight: "500", fontSize: 11, color: "#877965" },
  active: { color: "#914732", fontWeight: "700" },
});
