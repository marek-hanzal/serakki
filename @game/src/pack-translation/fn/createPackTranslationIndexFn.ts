import { match } from "ts-pattern";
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
	const items = new Map<number, FieldTranslations>();
	const lines = new Map<number, FieldTranslations>();
	const spaces = new Map<number, FieldTranslations>();
	const hints = new Map<number, Map<number, Map<string, string>>>();
	const counters = new Map<number, string>();
	for (const entry of config.translations?.[language] ?? []) {
		if (
			entry.translation.trim().length === 0 ||
			live.get(readPackTranslationSlotKeyFn(entry.target, entry.value)) !== entry.value
		)
			continue;
		match(entry.target)
			.with(
				{
					type: "space",
				},
				(target) => {
					const fields = spaces.get(target.spaceUid) ?? {};
					fields[target.field] = entry.translation;
					spaces.set(target.spaceUid, fields);
				},
			)
			.with(
				{
					type: "counter",
				},
				(target) => {
					counters.set(target.counterUid, entry.translation);
				},
			)
			.with(
				{
					type: "game",
				},
				(target) => {
					game[target.field] = entry.translation;
				},
			)
			.with(
				{
					type: "item",
				},
				(target) => {
					const fields = items.get(target.itemUid) ?? {};
					fields[target.field] = entry.translation;
					items.set(target.itemUid, fields);
				},
			)
			.with(
				{
					type: "condition",
				},
				(target) => {
					const { conditionUid } = target;
					const owner =
						hints.get(target.ownerItemUid) ?? new Map<number, Map<string, string>>();
					const translated = owner.get(conditionUid) ?? new Map<string, string>();
					translated.set(entry.value, entry.translation);
					owner.set(conditionUid, translated);
					hints.set(target.ownerItemUid, owner);
				},
			)
			.with(
				{
					type: "line",
				},
				(target) => {
					const fields = lines.get(target.lineUid) ?? {};
					fields[target.field] = entry.translation;
					lines.set(target.lineUid, fields);
				},
			)
			.exhaustive();
	}
	return {
		translateGameFn: (field, source) => game[field] ?? source,
		translateItemFn: (itemUid, field, source) => items.get(itemUid)?.[field] ?? source,
		translateLineFn: (lineUid, field, source) => lines.get(lineUid)?.[field] ?? source,
		translateSpaceFn: (spaceUid, field, source) => spaces.get(spaceUid)?.[field] ?? source,
		translateHintFn: (ownerItemUid, conditionUid, source) =>
			hints.get(ownerItemUid)?.get(conditionUid)?.get(source) ?? source,
		translateCounterFn: (counterUid, source) => counters.get(counterUid) ?? source,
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
