import { useLocale } from "../i18n/LocaleContext";
import type { TranslationKey } from "../../../../packages/domain/src";

type CommunityKey<T extends TranslationKey = TranslationKey> = T extends `community.${infer K}` ? K : never;
export type Copy = (key: CommunityKey) => string;

export function useCommunityCopy(): Copy {
  const { t } = useLocale();
  return key => t(`community.${key}`);
}
