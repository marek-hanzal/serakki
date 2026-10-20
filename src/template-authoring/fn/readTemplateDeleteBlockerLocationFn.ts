import type { GameConfig } from "~/game-config/type/GameConfig";
import { readSectionForPathFn } from "~/item-authoring/fn/readSectionForPathFn";
import type { SectionId } from "~/item-authoring/type/SectionId";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { createTranslatorFn } from "~/translation/fn/createTranslatorFn";

const sectionLabelById: Partial<Record<SectionId, string>> = {
	production: "Production",
	interval: "Interval",
	lifetime: "Lifetime",
	merges: "Merges",
	units: "Units",
};

export namespace readTemplateDeleteBlockerLocationFn {
	export interface Props {
		readonly config: GameConfig;
		readonly path: ReadonlyArray<PropertyKey>;
		readonly translator: createTranslatorFn.Translator;
	}
	export type Output =
		| {
				readonly kind: "board";
				readonly space: number;
		  }
		| {
				readonly kind: "item";
				readonly item: ItemSchema.Type;
				readonly sectionId: SectionId;
				readonly sectionLabel: string;
				readonly location: string;
				readonly search: {
					readonly lineUid?: string;
					readonly merge?: number;
					readonly outcomeSet?: number;
					readonly outcomeRoll?: number;
					readonly outcomeIndex?: number;
				};
		  }
		| undefined;
}

/** Resolves a diagnostic against its current authored snapshot, never a retained route target. */
export const readTemplateDeleteBlockerLocationFn = ({
	config,
	path,
	translator,
}: readTemplateDeleteBlockerLocationFn.Props): readTemplateDeleteBlockerLocationFn.Output => {
	if (path[0] === "start" && path[1] === "spaces" && typeof path[2] === "number") {
		const assignment = config.start.spaces[path[2]];
		return assignment === undefined
			? undefined
			: {
					kind: "board",
					space: assignment.space,
				};
	}
	if (path[0] !== "items" || typeof path[1] !== "string") return undefined;
	const item = config.itemById.get(path[1]);
	if (item === undefined) return undefined;
	// Exact Item UIDs may equal schema tokens; only the Item-relative suffix describes ownership.
	const itemPath = path.slice(2);
	const lineIndex =
		itemPath[0] === "lines" && typeof itemPath[1] === "number" ? itemPath[1] : undefined;
	const mergeIndex =
		itemPath[0] === "merge" && typeof itemPath[1] === "number" ? itemPath[1] : undefined;
	const sectionId = readSectionForPathFn(itemPath, item.lines);
	const readIndexFn = (name: string) => {
		const position = itemPath.indexOf(name);
		const value = itemPath[position + 1];
		return position >= 0 && typeof value === "number" ? value : undefined;
	};
	const tablePosition = itemPath.indexOf("outcome");
	const setValue = itemPath[tablePosition + 1];
	const outcomePosition = itemPath.lastIndexOf("outcome");
	const outcomeValue = itemPath[outcomePosition + 1];
	const outcomeSet = tablePosition >= 0 && typeof setValue === "number" ? setValue : undefined;
	const outcomeRoll = readIndexFn("roll");
	const outcomeIndex =
		outcomePosition >= 0 && typeof outcomeValue === "number" ? outcomeValue : undefined;
	const location = [
		...(lineIndex === undefined
			? []
			: [
					item.lines[lineIndex]?.title ||
						`${translator.textFn("Production line")} ${lineIndex + 1}`,
				]),
		...(mergeIndex === undefined
			? []
			: [
					`${translator.textFn("Merge")} ${mergeIndex + 1}`,
				]),
		...(outcomeSet === undefined
			? []
			: [
					`${translator.textFn("Outcome set")} ${outcomeSet + 1}`,
				]),
		...(outcomeRoll === undefined
			? []
			: [
					`${translator.textFn("Roll")} ${outcomeRoll + 1}`,
				]),
		...(outcomeIndex === undefined
			? []
			: [
					`${translator.textFn("Outcome")} ${outcomeIndex + 1}`,
				]),
		translator.textFn(itemPath.includes("space") ? "Inventory" : "Template"),
	];
	return {
		kind: "item",
		item,
		sectionId,
		sectionLabel: translator.textFn(sectionLabelById[sectionId] ?? "Item"),
		location: location.join(" › "),
		search: {
			lineUid: lineIndex === undefined ? undefined : item.lines[lineIndex]?.uid,
			merge: mergeIndex,
			outcomeSet,
			outcomeRoll,
			outcomeIndex,
		},
	};
};
