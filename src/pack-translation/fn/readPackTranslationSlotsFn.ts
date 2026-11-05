import { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";
import { readItemLineEntriesFn } from "~/game-config-validation/fn/readItemLineEntriesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { PackTranslationTargetSchema } from "~/pack-translation/schema/PackTranslationTargetSchema";

const fieldLabels = {
	title: "Title",
	introduction: "Introduction",
	description: "Description",
	hint: "Hint",
} as const;

export namespace readPackTranslationSlotsFn {
	export interface Slot {
		readonly target: PackTranslationTargetSchema.Type;
		readonly ref: string;
		readonly value: string;
	}
}

/** Current authored player text only. A hint's English value survives rule reorder within its RuleSet. */
export const readPackTranslationSlotsFn = (
	config: GameConfig,
): readonly readPackTranslationSlotsFn.Slot[] => {
	const slots: readPackTranslationSlotsFn.Slot[] = [];
	const addFn = (
		target: PackTranslationTargetSchema.Type,
		ref: string,
		value: string | undefined,
	) => {
		if (value === undefined || value.trim().length === 0) return;
		slots.push({
			target,
			ref,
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
			`Game: ${config.meta.title} / ${fieldLabels[field]}`,
			config.meta[field],
		);
	for (const [itemUid, item] of config.itemById) {
		const itemRef = `Item: ${item.title} (${JSON.stringify(itemUid)})`;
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
				`${itemRef} / ${fieldLabels[field]}`,
				item[field],
			);
		for (const { line } of readItemLineEntriesFn({
			item,
			itemUid: item.uid,
		})) {
			const lineRef = `${itemRef} / Line: ${line.title} (${JSON.stringify(line.uid)})`;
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
					`${lineRef} / ${fieldLabels[field]}`,
					line[field],
				);
		}
		for (const condition of item.conditions)
			for (const ruleSet of condition.ruleSets) {
				const hints = new Set<string>();
				for (const { hint } of ruleSet.rules) {
					if (hint === undefined || hints.has(hint)) continue;
					hints.add(hint);
					addFn(
						{
							type: "ruleset",
							ownerItemUid: itemUid,
							ruleSetUid: ruleSet.uid,
							field: "hint",
						},
						`${itemRef} / Condition: ${condition.title} / Group: ${ruleSet.title} (${JSON.stringify(ruleSet.uid)}) / Hint`,
						hint,
					);
				}
			}
		for (const counter of item.counters ?? [])
			addFn(
				{
					type: "counter",
					ownerItemUid: itemUid,
					counterUid: counter.uid,
					field: "title",
				},
				`${itemRef} / Counter: ${counter.title} (${JSON.stringify(counter.uid)}) / Name`,
				counter.title,
			);
	}

	for (const space of config.spaces)
		for (const { line } of readSpaceLineEntriesFn(space))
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
					`Space: ${space.title} (${JSON.stringify(space.uid)}) / Line: ${line.title} (${JSON.stringify(line.uid)}) / ${fieldLabels[field]}`,
					line[field],
				);

	return slots;
};
