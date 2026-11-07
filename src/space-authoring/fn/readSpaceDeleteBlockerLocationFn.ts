import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { match, P } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readSectionForPathFn } from "~/item-authoring/fn/readSectionForPathFn";
import type { SectionId } from "~/item-authoring/type/SectionId";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

const sectionLabelById: Partial<Record<SectionId, string>> = {
	conditions: "Conditions",
	reactions: "Reactions",
	production: "Production",
	interval: "Interval",
	apply: "Apply",
	receive: "Receive",
};

export namespace readSpaceDeleteBlockerLocationFn {
	export interface Props {
		readonly config: GameConfig;
		readonly path: ReadonlyArray<PropertyKey>;
	}
	export type Output =
		| {
				readonly kind: "board";
				readonly space: string;
		  }
		| {
				readonly kind: "space";
				readonly space: SpaceSchema.Type;
				readonly sectionId: "general" | "reactions";
				readonly reactionUid?: string;
				readonly intervalUid?: string;
				readonly lineUid?: string;
				readonly outcomeSet?: number;
				readonly outcomeRoll?: number;
				readonly outcomeIndex?: number;
				readonly location: string;
		  }
		| {
				readonly kind: "item";
				readonly item: ItemSchema.Type;
				readonly sectionId: SectionId;
				readonly sectionLabel: string;
				readonly location: string;
				readonly search: {
					readonly ruleSetUid?: string;
					readonly conditionUid?: string;
					readonly lineUid?: string;
					readonly productionUid?: string;
					readonly reactionUid?: string;
					readonly intervalUid?: string;
					readonly interaction?: number;
					readonly interactionBranch?: InteractionSchema.Participant;
					readonly outcomeSet?: number;
					readonly outcomeRoll?: number;
					readonly outcomeIndex?: number;
				};
		  }
		| undefined;
}

interface SpaceRecipeLocation {
	readonly line?: WeightedLinesSchema.Candidate;
	readonly sectionId: "general" | "reactions";
	readonly reactionUid?: string;
	readonly intervalUid?: string;
	readonly outcomeSet?: number;
	readonly outcomeRoll?: number;
	readonly outcomeIndex?: number;
}

const readPathIndexFn = (path: readonly PropertyKey[], field: string) => {
	const position = path.lastIndexOf(field);
	const value = path[position + 1];
	return position >= 0 && typeof value === "number" ? value : undefined;
};

/** Resolves a diagnostic against its current snapshot; indexed prefixes ignore length and trailing cells. */
export const readSpaceDeleteBlockerLocationFn = ({
	config,
	path,
}: readSpaceDeleteBlockerLocationFn.Props): readSpaceDeleteBlockerLocationFn.Output =>
	match<Readonly<Record<number, PropertyKey | undefined>>>(path)
		.returnType<readSpaceDeleteBlockerLocationFn.Output>()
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
			},
			({ index }) => {
				const space = config.spaces[index];
				if (space === undefined) return undefined;
				const recipe = match(path.slice(2))
					.returnType<SpaceRecipeLocation>()
					.with(
						[
							"reactions",
							P.number,
							"lines",
							P.number,
							...P.array(),
						],
						([, reactionIndex, , index]) => {
							const reaction = space.reactions?.[reactionIndex];
							return {
								line:
									reaction?.type === "sequence"
										? undefined
										: reaction?.lines[index],
								sectionId: "reactions" as const,
								reactionUid: reaction?.uid,
								outcomeIndex: undefined,
							};
						},
					)
					.with(
						[
							"reactions",
							P.number,
							"outcome",
							P.number,
							...P.array(),
						],
						([, reactionIndex, , outcomeIndex]) => ({
							line: undefined,
							sectionId: "reactions" as const,
							reactionUid: space.reactions?.[reactionIndex]?.uid,
							outcomeIndex,
						}),
					)
					.with(
						[
							"interval",
							P.number,
							"lines",
							P.number,
							...P.array(),
						],
						([, timerIndex, , index]) => {
							const timer = space.interval?.[timerIndex];
							return {
								line:
									timer === undefined
										? undefined
										: readTimerLinesFn(timer)?.[index],
								sectionId: "general",
								intervalUid: timer?.uid,
							};
						},
					)
					.with(
						[
							"interval",
							P.number,
							P.union("outcome", "roll", "sets"),
							P.number,
							...P.array(),
						],
						(path) => ({
							sectionId: "general",
							intervalUid: space.interval?.[path[1]]?.uid,
							outcomeSet: readPathIndexFn(path, "sets"),
							outcomeRoll: readPathIndexFn(path, "roll"),
							outcomeIndex: readPathIndexFn(path, "outcome"),
						}),
					)
					.otherwise(() => ({
						line: undefined,
						sectionId: "general" as const,
						reactionUid: undefined,
						outcomeIndex: undefined,
					}));
				return {
					kind: "space",
					space,
					sectionId: recipe.sectionId,
					lineUid: recipe.line?.uid,
					reactionUid: recipe.reactionUid,
					intervalUid: recipe.intervalUid,
					outcomeSet: recipe.outcomeSet,
					outcomeRoll: recipe.outcomeRoll,
					...(recipe.outcomeIndex === undefined
						? {}
						: {
								outcomeIndex: recipe.outcomeIndex,
							}),
					location:
						recipe.line?.title ??
						space.reactions?.find(({ uid }) => uid === recipe.reactionUid)?.title ??
						(recipe.sectionId === "general"
							? "Space"
							: (sectionLabelById[recipe.sectionId] ?? "Space")),
				};
			},
		)
		.with(
			{
				0: "items",
				1: P.select("itemUid", P.string),
			},
			({ itemUid }) => {
				const item = config.itemById.get(itemUid);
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
				const reaction = match(itemPath)
					.with(
						[
							"reactions",
							P.number,
							...P.array(),
						],
						([, index]) => item.reactions?.[index],
					)
					.otherwise(() => undefined);
				const recipe = match<Readonly<Record<number, PropertyKey | undefined>>>(itemPath)
					.with(
						{
							0: "reactions",
							1: P.number,
							2: "lines",
							3: P.select("index", P.number),
						},
						({ index }) => {
							const line = match(reaction)
								.with(
									{
										type: "sequence",
									},
									() => undefined,
								)
								.otherwise((reaction) => reaction?.lines[index]);
							return {
								label: line?.title || `Line ${index + 1}`,
								lineUid: line?.uid,
								productionUid: undefined,
							};
						},
					)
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
								lineUid: production?.uid,
								productionUid: production?.uid,
							};
						},
					)
					.with(
						{
							0: "interval",
							1: P.select("timerIndex", P.number),
							2: "lines",
							3: P.select("index", P.number),
						},
						({ timerIndex, index }) => {
							const timer = item.interval?.[timerIndex];
							const line =
								timer === undefined ? undefined : readTimerLinesFn(timer)?.[index];
							return {
								label: line?.title || `Line ${index + 1}`,
								lineUid: line?.uid,
								productionUid: undefined,
							};
						},
					)
					.otherwise(() => undefined);
				const interactionIndex =
					itemPath[0] === "interactions" && typeof itemPath[1] === "number"
						? itemPath[1]
						: undefined;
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
				const condition =
					itemPath[0] === "conditions" && typeof itemPath[1] === "number"
						? item.conditions[itemPath[1]]
						: undefined;
				const rule =
					condition === undefined
						? undefined
						: readConditionNodesFn(condition.root).find(
								({ node, path }) =>
									node.type !== "group" &&
									path.every((part, index) => part === itemPath[index + 2]),
							);
				const ruleSet = rule?.parent;
				const ruleIndex = rule?.index;
				const setIndex = readPathIndexFn(itemPath, "sets");
				const outcomeSet = setIndex ?? (itemPath.includes("outcome") ? 0 : undefined);
				const outcomeRoll = readPathIndexFn(itemPath, "roll");
				const outcomeIndex = readPathIndexFn(itemPath, "outcome");
				const location = [
					...(ruleSet === undefined
						? []
						: [
								ruleSet.title || ruleSet.operator.toUpperCase(),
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
					"Space",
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
						lineUid: recipe?.lineUid,
						productionUid: recipe?.productionUid,
						reactionUid: reaction?.uid,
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
