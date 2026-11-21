// long-file: 260 lines; one diagnostic-path location mapper: the starting board, Space and Item owners each resolve against the current snapshot, and the Item branch reads section, Rule, Line, Interaction and Outcome identity from one Item-relative path.
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";
import { match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readSectionForPathFn } from "~studio/item-authoring/fn/readSectionForPathFn";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SpaceSection } from "~studio/space-authoring/type/SpaceSection";

const sectionLabelById: Partial<Record<SectionId, string>> = {
	conditions: "Conditions",
	production: "Production",
	interval: "Interval",
	apply: "Apply",
	receive: "Receive",
};

export namespace readDiagnosticLocationFn {
	export interface Props {
		readonly config: GameConfig;
		readonly path: ReadonlyArray<PropertyKey>;
	}
	export type Output =
		| {
				readonly kind: "board";
				readonly space: number;
		  }
		| {
				readonly kind: "space";
				readonly space: GameConfig["spaces"][number];
				readonly sectionId: SpaceSection;
		  }
		| {
				readonly kind: "item";
				readonly item: ItemSchema.Type;
				readonly sectionId: SectionId;
				readonly sectionLabel: string;
				readonly location: string;
				readonly search: {
					readonly ruleSetUid?: number;
					readonly conditionUid?: number;
					readonly productionUid?: number;
					readonly intervalUid?: number;
					readonly interaction?: number;
					readonly interactionBranch?: InteractionParticipant;
					readonly outcomeSet?: number;
					readonly outcomeRoll?: number;
					readonly outcomeIndex?: number;
				};
		  }
		| undefined;
}

const readPathIndexFn = (path: readonly PropertyKey[], field: string) => {
	const position = path.lastIndexOf(field);
	const value = path[position + 1];
	return position >= 0 && typeof value === "number" ? value : undefined;
};

/** Resolves a diagnostic against its current snapshot; indexed prefixes ignore length and trailing cells. */
export const readDiagnosticLocationFn = ({
	config,
	path,
}: readDiagnosticLocationFn.Props): readDiagnosticLocationFn.Output =>
	match<Readonly<Record<number, PropertyKey | undefined>>>(path)
		.returnType<readDiagnosticLocationFn.Output>()
		.with(
			{
				0: "start",
				1: "initialSpaceUids",
				2: P.select("index", P.number),
			},
			({ index }) => {
				const assignment = config.start.initialSpaceUids[index];
				return assignment === undefined
					? undefined
					: {
							kind: "board",
							space: assignment,
						};
			},
		)
		.with(
			{
				0: "start",
				1: "currentSpaceUid",
			},
			() => ({
				kind: "board",
				space: config.start.currentSpaceUid,
			}),
		)
		.with(
			{
				0: "spaces",
				1: P.select("index", P.number),
				2: "atmosphereUid",
			},
			({ index }) => {
				const space = config.spaces.at(index);
				return space === undefined
					? undefined
					: {
							kind: "space",
							space,
							sectionId: "atmosphere",
						};
			},
		)
		.with(
			{
				0: "items",
				1: P.select("itemUid", P.union(P.number, P.string)),
			},
			({ itemUid }) => {
				const item = config.itemById.get(Number(itemUid));
				if (item === undefined) return undefined;
				// Exact Item UIDs may equal schema tokens; only the Item-relative suffix describes ownership.
				const itemPath = path.slice(2);
				const intervalUid = match(itemPath)
					.with(
						[
							"interval",
							P.number,
							...P.array(),
						],
						([, index]) => item.interval?.[index]?.uid,
					)
					.otherwise(() => undefined);
				const recipe = match<Readonly<Record<number, PropertyKey | undefined>>>(itemPath)
					.with(
						{
							0: "production",
							1: "lines",
							2: P.select("index", P.number),
						},
						({ index }) => {
							const production = item.production?.lines[index];
							return {
								label: production?.title || `Production ${index + 1}`,
								productionUid: production?.uid,
							};
						},
					)

					.otherwise(() => undefined);
				const interactionIndex = match<Readonly<Record<number, PropertyKey | undefined>>>(
					itemPath,
				)
					.with(
						{
							0: "interactions",
							1: P.select(P.number),
						},
						(index) => index,
					)
					.otherwise(() => undefined);
				const interactionBranch = match(itemPath)
					.with(
						[
							"interactions",
							P.number,
							P.select(P.union("dragged", "receiver")),
							...P.array(),
						],
						(branch) => branch,
					)
					.otherwise(() => undefined);
				const sectionId = readSectionForPathFn(itemPath, item);
				const condition = match<Readonly<Record<number, PropertyKey | undefined>>>(itemPath)
					.with(
						{
							0: "conditions",
							1: P.select(P.number),
						},
						(index) => item.conditions[index],
					)
					.otherwise(() => undefined);
				const rule =
					condition === undefined
						? undefined
						: readConditionNodesFn(condition.root).find(
								({ node, path }) =>
									node.type !== "group" &&
									path.every((part, index) => part === itemPath[index + 2]),
							);
				const ruleSet = rule?.parent;
				// An untitled group or a root Rule shows its Condition title, so sibling rows stay distinct.
				const ruleSetTitle = ruleSet?.title || condition?.title;
				const ruleIndex = rule?.index;
				const setIndex = readPathIndexFn(itemPath, "sets");
				const outcomeSet = setIndex ?? (itemPath.includes("outcome") ? 0 : undefined);
				const outcomeRoll = readPathIndexFn(itemPath, "roll");
				const outcomeIndex = readPathIndexFn(itemPath, "outcome");
				const location = [
					...(ruleSetTitle === undefined
						? []
						: [
								ruleSetTitle,
							]),
					...(ruleIndex === undefined
						? []
						: [
								`Rule ${ruleIndex + 1}`,
							]),
					...(recipe === undefined
						? []
						: [
								recipe.label,
							]),
					...(interactionIndex === undefined
						? []
						: [
								`Interaction ${interactionIndex + 1}`,
							]),
					...(interactionBranch === undefined
						? []
						: [
								interactionBranch === "dragged"
									? "Dragged Outputs"
									: "Target Outputs",
							]),
					...(setIndex === undefined
						? []
						: [
								`Outcome set ${setIndex + 1}`,
							]),
					...(outcomeRoll === undefined
						? []
						: [
								`Roll ${outcomeRoll + 1}`,
							]),
					...(outcomeIndex === undefined
						? []
						: [
								`Outcome ${outcomeIndex + 1}`,
							]),
				];
				return {
					kind: "item",
					item,
					sectionId,
					sectionLabel: sectionLabelById[sectionId] ?? "Item",
					location: location.join(" › "),
					search: {
						ruleSetUid: ruleSet?.uid,
						conditionUid: condition?.uid,
						productionUid: recipe?.productionUid,
						intervalUid,
						interaction: interactionIndex,
						interactionBranch,
						outcomeSet,
						outcomeRoll,
						outcomeIndex,
					},
				};
			},
		)
		.otherwise(() => undefined);
