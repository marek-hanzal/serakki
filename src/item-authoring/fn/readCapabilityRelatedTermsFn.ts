import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { GameConfig } from "~/game-config/type/GameConfig";

/** Indexes authored references only; it never expands the related items' own capabilities. */
export const readCapabilityRelatedTermsFn = (
	capability: ProductionDraft.Line | ProductionDraft.Merge,
	items: GameConfig["itemById"],
): readonly string[] => {
	const ids = new Set<string>();
	if ("input" in capability) {
		for (const input of capability.input) ids.add(input.query.selector.itemUid);
		for (const rule of capability.rules)
			for (const when of rule.when)
				if (when.type !== "in-stack") ids.add(when.query.selector.itemUid);
	} else {
		if (capability.action !== "space") ids.add(capability.target.itemUid);
		if (capability.effect === "replace" || capability.effect === "stack")
			ids.add(capability.result);
	}
	for (const set of capability.outcome ?? []) {
		for (const rule of set.rules)
			for (const when of rule.when)
				if (when.type !== "in-stack") ids.add(when.query.selector.itemUid);
		for (const roll of set.roll) {
			for (const drop of roll.outcome) {
				if (drop.type === "item" || drop.type === "stack") ids.add(drop.itemUid);
				for (const rule of drop.rules)
					for (const when of rule.when)
						if (when.type !== "in-stack") ids.add(when.query.selector.itemUid);
			}
		}
	}
	return [
		...new Set(
			[
				...ids,
			].flatMap((id) => [
				id,
				items.get(id)?.title ?? id,
			]),
		),
	];
};
