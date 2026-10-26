import type { PackTranslationLookup } from "~/pack-translation/type/PackTranslationLookup";

/** Select one language pointer; English needs no index and keeps the source. */
export interface PackTranslationIndex {
	readonly cs: PackTranslationLookup;
	readonly "zh-Hans": PackTranslationLookup;
}
