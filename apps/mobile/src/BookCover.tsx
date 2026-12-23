import React, { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { Book } from "../../../packages/domain/src";
import CachedCover from "./CachedCover";
import { LanguageStripe } from "./BookExtras";
import { portraitRatio } from "./cover-geometry";
import { palette } from "./theme";

/** Every cell has exactly the same portrait frame and full-width language stripe.
 * Nonstandard artwork is contained, never stretched or cropped. No measurement or resize state. */
export default memo(function BookCover({book,large=false,fallback,fallbackColor}:{book:Book;large?:boolean;fallback:React.ReactNode;fallbackColor:string}) {
  return <View style={[styles.frame,large&&styles.large]}>
    <View style={[styles.artwork,!book.cover_url&&{backgroundColor:fallbackColor}]}>
      {book.cover_url?<CachedCover book={book}/>:fallback}
    </View>
    <LanguageStripe language={book.language}/>
  </View>;
});
const styles=StyleSheet.create({
  frame:{width:"100%",alignSelf:"center",borderRadius:8,overflow:"hidden",backgroundColor:palette.placeholder},
  large:{width:190,maxWidth:"75%"},
  artwork:{width:"100%",aspectRatio:portraitRatio,overflow:"hidden",backgroundColor:palette.placeholder},
});
