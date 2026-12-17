import React, { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { Book } from "../../../packages/domain/src";
import CachedCover, { coverIdentity } from "./CachedCover";
import { LanguageStripe } from "./BookExtras";
import { fitCover, portraitRatio } from "./cover-geometry";

const knownRatios = new Map<string, number>();

/** A stable portrait slot, but the artwork and language stripe fit the
 * actual image proportions. No colored letterbox, stretching or cropping. */
export default function BookCover({ book, large = false, fallback, fallbackColor }: {
  book: Book; large?: boolean; fallback: React.ReactNode; fallbackColor: string;
}) {
  const identity = coverIdentity(book);
  const [slotWidth, setSlotWidth] = useState(0);
  const [ratio, setRatio] = useState(() => knownRatios.get(identity) || portraitRatio);
  const dimensions = useCallback((width: number, height: number) => {
    const next = width / height;
    if (!Number.isFinite(next) || next <= 0) return;
    if (knownRatios.size >= 400 && !knownRatios.has(identity)) knownRatios.clear();
    knownRatios.set(identity, next);
    setRatio(old => Math.abs(old - next) < 0.001 ? old : next);
  }, [identity]);
  // The neutral area belongs to the catalogue, not to the cover. Keep the
  // bottoms and stripes aligned across the row even for nonstandard formats.
  const fitted = fitCover(slotWidth, ratio);
  const frameWidth = fitted?.width ?? "100%";
  return (
    <View style={{ width: large ? 200 : "100%", alignSelf: "center", alignItems: "center" }}
      onLayout={event => setSlotWidth(event.nativeEvent.layout.width)}>
      <View style={styles.slot}>
        <View style={[styles.artwork, {
          width: frameWidth, height: fitted?.height ?? "100%",
          backgroundColor: book.cover_url ? "transparent" : fallbackColor,
        }]}>
          {book.cover_url ? <CachedCover key={identity} book={book} onDimensions={dimensions}/> : fallback}
        </View>
      </View>
      <View style={{ width: frameWidth }}><LanguageStripe language={book.language}/></View>
    </View>
  );
}
const styles = StyleSheet.create({
  slot: { width: "100%", aspectRatio: portraitRatio, alignItems: "center", justifyContent: "flex-end" },
  artwork: { borderTopLeftRadius: 5, borderTopRightRadius: 5, overflow: "hidden" },
});
