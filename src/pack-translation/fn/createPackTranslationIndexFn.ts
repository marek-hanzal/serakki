import type { GameConfig } from "~/game-config/type/GameConfig";
import type { PackTranslationIndex } from "~/pack-translation/type/PackTranslationIndex";
import type { PackTranslationLookup } from "~/pack-translation/type/PackTranslationLookup";
import type { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";
import { readPackTranslationSlotsFn } from "~/pack-translation/fn/readPackTranslationSlotsFn";
import { readPackTranslationSlotKeyFn } from "~/pack-translation/fn/readPackTranslationSlotKeyFn";

type FieldTranslations = Partial<Record<"title" | "description" | "introduction", string>>;

const createLocaleFn = (
	config: GameConfig,
	language: PackTranslationLanguageSchema.Type,
	live: ReadonlyMap<string, string>,
): PackTranslationLookup => {
	const game: FieldTranslations = {};
	const items = new Map<string, FieldTranslations>();
	const lines = new Map<string, FieldTranslations>();
	const hints = new Map<string, Map<string, string>>();
	for (const entry of config.translations?.[language] ?? []) {
		if (
			entry.translation.trim().length === 0 ||
			live.get(readPackTranslationSlotKeyFn(entry.target, entry.value)) !== entry.value
		)
			continue;
		const target = entry.target;
		if (target.type === "game") {
			game[target.field] = entry.translation;
			continue;
		}
		if (target.type === "item") {
			const fields = items.get(target.itemUid) ?? {};
			fields[target.field] = entry.translation;
			items.set(target.itemUid, fields);
			continue;
		}
		if (target.field === "hint") {
			const translated = hints.get(target.lineUid) ?? new Map<string, string>();
			translated.set(entry.value, entry.translation);
			hints.set(target.lineUid, translated);
			continue;
		}
		const fields = lines.get(target.lineUid) ?? {};
		fields[target.field] = entry.translation;
		lines.set(target.lineUid, fields);
	}
	return {
		translateGameFn: (field, source) => game[field] ?? source,
		translateItemFn: (itemUid, field, source) => items.get(itemUid)?.[field] ?? source,
		translateLineFn: (lineUid, field, source) => lines.get(lineUid)?.[field] ?? source,
		translateHintFn: (lineUid, source) => hints.get(lineUid)?.get(source) ?? source,
	};
};

/** All construction and source matching belongs to config admission, never a render lookup. */
export const createPackTranslationIndexFn = (config: GameConfig): PackTranslationIndex => {
	const live = new Map(
		readPackTranslationSlotsFn(config).map((slot) => [
			readPackTranslationSlotKeyFn(slot.target, slot.value),
			slot.value,
		]),
	);
	return {
		cs: createLocaleFn(config, "cs", live),
		"zh-Hans": createLocaleFn(config, "zh-Hans", live),
	};
};
