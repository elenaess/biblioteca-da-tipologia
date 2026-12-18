import React, { forwardRef } from "react";
import { Platform, Text as NativeText, TextInput as NativeInput, type TextProps, type TextInputProps } from "react-native";
import { typography } from "./theme";

// Android embeds the font family at build time, so there is no runtime download or font-loading gate.
const family = Platform.OS === "android" ? typography.family : "System";
export const Text = forwardRef<NativeText, TextProps>(function Text({style,...props},ref) {
  return <NativeText ref={ref} {...props} style={[{fontFamily:family}, style]}/>;
});
export const TextInput = forwardRef<NativeInput, TextInputProps>(function TextInput({style,...props},ref) {
  return <NativeInput ref={ref} {...props} style={[{fontFamily:family}, style]}/>;
});
