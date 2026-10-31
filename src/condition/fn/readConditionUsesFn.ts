import type { GameConfig } from "~/game-config/type/GameConfig";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { OutcomeConditionFields } from "~/outcome/constant/OutcomeConditionFields";
import { LineConditionFields } from "~/production-line/constant/LineConditionFields";
import type { ProductionSchema } from "~/production/schema/ProductionSchema";
import { ProductionConditionFields } from "~/production/constant/ProductionConditionFields";
import type { LineSchema } from "~/production-line/schema/LineSchema";

interface OutcomeUse {
	readonly type: "outcome";
	readonly item: ItemSchema.Type;
	readonly owner:
		| {
				readonly type: "line";
				readonly line: LineSchema.Type;
		  }
		| {
				readonly type: "merge";
				readonly merge: MergeSchema.Type;
				readonly mergeIndex: number;
		  };
	readonly occurrences: ReadonlyArray<
		{
			readonly field: (typeof OutcomeConditionFields)[number];
			readonly path: Readonly<DiagnosticPathSchema.Type>;
			readonly setIndex: number;
		} & (
			| {
					readonly scope: "set";
			  }
			| {
					readonly scope: "outcome";
					readonly rollIndex: number;
					readonly outcomeIndex: number;
			  }
		)
	>;
}

export namespace readConditionUsesFn {
	export type Use =
		| OutcomeUse
		| {
				readonly type: "line";
				readonly item: ItemSchema.Type;
				readonly line: LineSchema.Type;
				readonly fields: ReadonlyArray<(typeof LineConditionFields)[number]>;
		  }
		| {
				readonly type: "production";
				readonly item: ItemSchema.Type;
				readonly production: ProductionSchema.Type;
				readonly fields: ReadonlyArray<(typeof ProductionConditionFields)[number]>;
		  }
		| {
				readonly type: "influence";
				readonly influence: InfluenceSchema.Type;
		  };
}

const readOutcomeUseFn = (
	conditionUid: string,
	item: ItemSchema.Type,
	owner: OutcomeUse["owner"],
	table: OutcomeTableSchema.Type | undefined,
	path: Readonly<DiagnosticPathSchema.Type>,
): OutcomeUse | undefined => {
	const occurrences: Array<OutcomeUse["occurrences"][number]> = [];
	for (const [setIndex, set] of (table ?? []).entries()) {
		const setPath = [
			...path,
			setIndex,
		];
		for (const field of OutcomeConditionFields)
			if (set[field] === conditionUid)
				occurrences.push({
					scope: "set",
					setIndex,
					field,
					path: [
						...setPath,
						field,
					],
				});
		for (const [rollIndex, roll] of set.roll.entries())
			for (const [outcomeIndex, outcome] of roll.outcome.entries())
				for (const field of OutcomeConditionFields)
					if (outcome[field] === conditionUid)
						occurrences.push({
							scope: "outcome",
							setIndex,
							rollIndex,
							outcomeIndex,
							field,
							path: [
								...setPath,
								"roll",
								rollIndex,
								"outcome",
								outcomeIndex,
								field,
							],
						});
	}
	return occurrences.length === 0
		? undefined
		: {
				type: "outcome",
				item,
				owner,
				occurrences,
			};
};

/** Direct Line gates and each Outcome table are independent consumers with exact occurrences. */
export const readConditionUsesFn = (
	conditionUid: string,
	config: Pick<GameConfig, "itemById" | "influences">,
): ReadonlyArray<readConditionUsesFn.Use> => {
	const uses: readConditionUsesFn.Use[] = [];
	for (const item of config.itemById.values()) {
		for (const [lineIndex, line] of item.lines.entries()) {
			const fields = LineConditionFields.filter((field) => line[field] === conditionUid);
			if (fields.length > 0)
				uses.push({
					type: "line",
					item,
					line,
					fields,
				});
			const outcome = readOutcomeUseFn(
				conditionUid,
				item,
				{
					type: "line",
					line,
				},
				line.outcome,
				[
					"items",
					item.uid,
					"lines",
					lineIndex,
					"outcome",
				],
			);
			if (outcome !== undefined) uses.push(outcome);
		}
		for (const production of item.production?.lines ?? []) {
			const fields = ProductionConditionFields.filter(
				(field) => production[field] === conditionUid,
			);
			if (fields.length > 0)
				uses.push({
					type: "production",
					item,
					production,
					fields,
				});
		}

		for (const [mergeIndex, merge] of (item.merge ?? []).entries()) {
			const outcome = readOutcomeUseFn(
				conditionUid,
				item,
				{
					type: "merge",
					merge,
					mergeIndex,
				},
				merge.outcome,
				[
					"items",
					item.uid,
					"merge",
					mergeIndex,
					"outcome",
				],
			);
			if (outcome !== undefined) uses.push(outcome);
		}
	}
	for (const influence of config.influences)
		if (influence.conditionUid === conditionUid)
			uses.push({
				type: "influence",
				influence,
			});
	return uses;
};
