import { match } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { PackTranslationExchangeSchema } from "~studio/pack-translation/schema/PackTranslationExchangeSchema";
import type { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";
import type { PackTranslationTargetSchema } from "~/pack-translation/schema/PackTranslationTargetSchema";
import { readPackTranslationSlotsFn } from "~/pack-translation/fn/readPackTranslationSlotsFn";
import { readPackTranslationSlotKeyFn } from "~/pack-translation/fn/readPackTranslationSlotKeyFn";
import { readItemLineEntriesFn } from "~/production/fn/readItemLineEntriesFn";

const fieldLabels = {
	title: "Title",
	introduction: "Introduction",
	description: "Description",
} as const;

/** Human-readable source locations of live slots; informational, never a slot identity. */
const createSlotRefFn = (config: GameConfig) => {
	const owners = new Map<string, string>();
	const ownerKeyFn = (type: string, ...uids: number[]) =>
		JSON.stringify([
			type,
			...uids,
		]);
	for (const [itemUid, item] of config.itemById) {
		const itemRef = `Item: ${item.title} (${JSON.stringify(itemUid)})`;
		owners.set(ownerKeyFn("item", itemUid), itemRef);
		for (const { line } of readItemLineEntriesFn({
			item,
			itemUid: item.uid,
		}))
			owners.set(
				ownerKeyFn("line", line.uid),
				`${itemRef} / Line: ${line.title} (${JSON.stringify(line.uid)})`,
			);
		for (const condition of item.conditions)
			owners.set(
				ownerKeyFn("condition", itemUid, condition.uid),
				`${itemRef} / Condition: ${condition.title} (${JSON.stringify(condition.uid)})`,
			);
	}
	for (const space of config.spaces)
		owners.set(
			ownerKeyFn("space", space.uid),
			`Space: ${space.title} (${JSON.stringify(space.uid)})`,
		);
	for (const counter of config.counters)
		owners.set(
			ownerKeyFn("counter", counter.uid),
			`Counter: ${counter.title} (${JSON.stringify(counter.uid)})`,
		);
	return (target: PackTranslationTargetSchema.Type) =>
		match(target)
			.with(
				{
					type: "game",
				},
				({ field }) => `Game: ${config.meta.title} / ${fieldLabels[field]}`,
			)
			.with(
				{
					type: "item",
				},
				({ itemUid, field }) =>
					`${owners.get(ownerKeyFn("item", itemUid))} / ${fieldLabels[field]}`,
			)
			.with(
				{
					type: "line",
				},
				({ lineUid, field }) =>
					`${owners.get(ownerKeyFn("line", lineUid))} / ${fieldLabels[field]}`,
			)
			.with(
				{
					type: "condition",
				},
				({ ownerItemUid, conditionUid }) =>
					`${owners.get(ownerKeyFn("condition", ownerItemUid, conditionUid))} / Hint`,
			)
			.with(
				{
					type: "space",
				},
				({ spaceUid, field }) =>
					`${owners.get(ownerKeyFn("space", spaceUid))} / ${fieldLabels[field]}`,
			)
			.with(
				{
					type: "counter",
				},
				({ counterUid }) => `${owners.get(ownerKeyFn("counter", counterUid))} / Name`,
			)
			.exhaustive();
};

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
	const refFn = createSlotRefFn(config);
	return {
		projectId: config.meta.id,
		language,
		entries: slots.map((slot) => ({
			...slot,
			ref: refFn(slot.target),
			translation: existing.get(readPackTranslationSlotKeyFn(slot.target, slot.value)) ?? "",
		})),
	};
};
