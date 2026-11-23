import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { readItemLineEntriesFn } from "~/production/fn/readItemLineEntriesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { PackTranslationTargetSchema } from "~/pack-translation/schema/PackTranslationTargetSchema";

export namespace readPackTranslationSlotsFn {
	export interface Slot {
		readonly target: PackTranslationTargetSchema.Type;
		readonly value: string;
	}
}

/** Current authored player text only. A hint retains its identity while moved within its Condition. */
export const readPackTranslationSlotsFn = (
	config: GameConfig,
): readonly readPackTranslationSlotsFn.Slot[] => {
	const slots: readPackTranslationSlotsFn.Slot[] = [];
	const addFn = (target: PackTranslationTargetSchema.Type, value: string | undefined) => {
		if (value === undefined || value.trim().length === 0) return;
		slots.push({
			target,
			value,
		});
	};
	for (const field of [
		"title",
		"introduction",
	] as const)
		addFn(
			{
				type: "game",
				field,
			},
			config.meta[field],
		);
	for (const [itemUid, item] of config.itemById) {
		for (const field of [
			"title",
			"description",
		] as const)
			addFn(
				{
					type: "item",
					itemUid,
					field,
				},
				item[field],
			);
		for (const { line } of readItemLineEntriesFn({
			item,
			itemUid: item.uid,
		})) {
			for (const field of [
				"title",
				"description",
			] as const)
				addFn(
					{
						type: "line",
						lineUid: line.uid,
						field,
					},
					line[field],
				);
		}
		for (const condition of item.conditions) {
			const hints = new Set<string>();
			for (const { node } of readConditionNodesFn(condition.root)) {
				if (node.type === "group" || node.hint === undefined || hints.has(node.hint))
					continue;
				hints.add(node.hint);
				addFn(
					{
						type: "condition",
						ownerItemUid: itemUid,
						conditionUid: condition.uid,
						field: "hint",
					},
					node.hint,
				);
			}
		}
	}
	for (const space of config.spaces) {
		for (const field of [
			"title",
			"description",
		] as const)
			addFn(
				{
					type: "space",
					spaceUid: space.uid,
					field,
				},
				space[field],
			);
	}
	for (const counter of config.counters)
		addFn(
			{
				type: "counter",
				counterUid: counter.uid,
				field: "title",
			},
			counter.title,
		);

	return slots;
};
