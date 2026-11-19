import type { GameConfig } from "~/game-config/type/GameConfig";
import type { PackTranslationExchangeSchema } from "~studio/pack-translation/schema/PackTranslationExchangeSchema";
import type { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";
import { readPackTranslationSlotsFn } from "~/pack-translation/fn/readPackTranslationSlotsFn";
import { readPackTranslationSlotKeyFn } from "~/pack-translation/fn/readPackTranslationSlotKeyFn";

/** Exports live slots; retained stale/dead translations never masquerade as current source. */
export const exportPackTranslationsFn = (
	config: GameConfig,
	language: PackTranslationLanguageSchema.Type,
): PackTranslationExchangeSchema.Type => {
	const slots = readPackTranslationSlotsFn(config);
	const live = new Map(
		slots.map((slot) => [
			readPackTranslationSlotKeyFn(slot.target, slot.value),
			slot.value,
		]),
	);
	const existing = new Map<string, string>();
	for (const entry of config.translations?.[language] ?? []) {
		const key = readPackTranslationSlotKeyFn(entry.target, entry.value);
		if (live.get(key) === entry.value) existing.set(key, entry.translation);
	}
	return {
		projectId: config.meta.id,
		language,
		entries: slots.map((slot) => ({
			...slot,
			translation: existing.get(readPackTranslationSlotKeyFn(slot.target, slot.value)) ?? "",
		})),
	};
};
