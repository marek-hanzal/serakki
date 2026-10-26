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

/** Current authored player text only. A hint's English value survives rule reorder within its Line. */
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
		for (const line of item.lines) {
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
			const hints = new Set<string>();
			for (const rule of line.rules) {
				if (rule.hint === undefined || hints.has(rule.hint)) continue;
				hints.add(rule.hint);
				addFn(
					{
						type: "line",
						lineUid: line.uid,
						field: "hint",
					},
					`${lineRef} / Hint`,
					rule.hint,
				);
			}
		}
	}
	return slots;
};
