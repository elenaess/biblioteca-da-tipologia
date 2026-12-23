import React, { useEffect, useState } from "react";
import { Alert, ActivityIndicator, View } from "react-native";
import { Text } from "./Typography";
import { MotionPressable as Pressable } from "./Motion";
import { core, pdfKey } from "./native-core";
import { repository } from "./client";
import type { Book } from "../../../packages/domain/src";
import { useLocale } from "./i18n/LocaleProvider";
import AppIcon from "./AppIcon";

export default function OfflinePdf({ book }: { book: Book }) {
  const key = pdfKey(book);
  const { locale } = useLocale();
  const copy = locale === "en" ? ["Download PDF for offline reading", "Remove offline copy", "Downloaded", "Could not update the offline copy."] :
    locale === "es" ? ["Descargar PDF para leer sin conexión", "Eliminar copia sin conexión", "Descargado", "No se pudo actualizar la copia."] :
    ["Baixar PDF para ler offline", "Remover cópia offline", "Salvo no aparelho", "Não foi possível atualizar a cópia offline."];
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    if (key && core) void core.localPdf(key).then(uri => { if (active) setSaved(!!uri); }).catch(() => {});
    return () => { active = false; };
  }, [key]);
  if (!key || !core || !repository) return null;
  const native = core, repo = repository;
  async function toggle() {
    if (!key || busy) return;
    setBusy(true);
    try {
      if (saved) {
        if (!await native.removePdf(key)) throw Error();
        setSaved(false);
      } else {
        await native.downloadPdf(key, await repo.pdfUrl(book));
        setSaved(true);
      }
    } catch { Alert.alert("PDF", copy[3]); }
    finally { setBusy(false); }
  }
  return <View style={{ marginVertical: 8, gap: 4 }}>
    <Pressable disabled={busy} onPress={() => void toggle()} style={{ flexDirection: "row", alignItems: "center", justifyContent:"center", gap: 9, minHeight: 44 }}>
      {busy ? <ActivityIndicator color="#914732"/> : <AppIcon name={saved ? "checkmark" : "download"} color="#914732" size={19}/>}
      <Text style={{ color: "#914732", flexShrink: 1, textAlign:"center", fontSize: 14 }}>{saved ? copy[1] : copy[0]}</Text>
    </Pressable>
    {saved && <Text style={{ color: "#536246", textAlign:"center", fontSize: 12 }}>{copy[2]}</Text>}
  </View>;
}
