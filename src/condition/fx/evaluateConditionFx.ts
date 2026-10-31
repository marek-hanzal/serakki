import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { z } from "zod";
import { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readItemInStackFn } from "~/item-location/fn/readItemInStackFn";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { readTileLightingFx } from "~/lighting/fx/readTileLightingFx";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";

export namespace evaluateConditionFx {
	export interface Props {
		readonly conditionUid: IdSchema.Type;
		readonly definitions: Pick<ItemSchema.Type, "uid" | "conditions" | "ruleSets">;
		readonly origin?: BoardLocationSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
		/** Pre-effect context may contain a newborn origin/subject absent from the pinned facts. */
		readonly contextRuntime?: RuntimeSchema.Type;
	}

	export type Error = ConditionEvaluationError | ItemNotFoundError | SpaceNotFoundError;

	export interface Result {
		readonly active: boolean;
		readonly hint?: string;
		readonly ruleSetUid: IdSchema.Type;
		readonly ruleIndex: number;
		readonly hintField: "hintTrue" | "hintFalse";
	}
}

interface RuleContext extends evaluateConditionFx.Props {
	readonly runtime: RuntimeSchema.Type;
	readonly ruleSetUid: IdSchema.Type;
	readonly ruleIndex: number;
}

const evaluatePrimitiveFx = Effect.fnUntraced(function* ({
	rule,
	definitions,
	origin,
	subjectItemId,
	runtime,
	contextRuntime,
	conditionUid,
	ruleSetUid,
	ruleIndex,
}: RuleContext & {
	readonly rule: RuleSchema.Type;
}) {
	const invalidOriginFn = () =>
		new ConditionEvaluationError({
			ownerItemUid: definitions.uid,
			conditionUid,
			ruleSetUid,
			ruleIndex,
			reason: "invalid-origin",
		});
	return yield* match(rule)
		.with(
			{
				type: "constant",
			},
			({ value }) => Effect.succeed(value),
		)
		.with(
			{
				type: "time",
			},
			({ min, max }) =>
				Effect.succeed(
					min <= max
						? runtime.time >= min && runtime.time <= max
						: runtime.time >= min || runtime.time <= max,
				),
		)
		.with(
			{
				type: "in-stack",
			},
			() =>
				Effect.gen(function* () {
					if (subjectItemId === undefined)
						return yield* new ConditionEvaluationError({
							ownerItemUid: definitions.uid,
							conditionUid,
							ruleSetUid,
							ruleIndex,
							reason: "missing-subject",
						});
					return readItemInStackFn({
						itemId: subjectItemId,
						runtime,
					});
				}),
		)
		.with(
			{
				type: "illumination",
			},
			({ min, max }) =>
				Effect.gen(function* () {
					if (origin === undefined)
						return yield* new ConditionEvaluationError({
							ownerItemUid: definitions.uid,
							conditionUid,
							ruleSetUid,
							ruleIndex,
							reason: "missing-origin",
						});
					const { illuminance } = yield* readTileLightingFx(origin, contextRuntime).pipe(
						Effect.mapError((error) =>
							match(error)
								.with(P.instanceOf(z.ZodError), invalidOriginFn)
								.with(
									{
										_tag: "LightingLocationError",
									},
									invalidOriginFn,
								)
								.otherwise((error) => error),
						),
					);
					return (
						(min === undefined || illuminance >= min) &&
						(max === undefined || illuminance <= max)
					);
				}),
		)
		.with(
			{
				type: P.union("exists", "count", "range"),
			},
			(rule) =>
				Effect.gen(function* () {
					if (origin === undefined)
						return yield* new ConditionEvaluationError({
							ownerItemUid: definitions.uid,
							conditionUid,
							ruleSetUid,
							ruleIndex,
							reason: "missing-origin",
						});
					const quantity = (yield* queryFx({
						candidates: "physical",
						origin,
						query: rule.query,
					})).length;
					return match(rule)
						.with(
							{
								type: "exists",
							},
							() => quantity > 0,
						)
						.with(
							{
								type: "count",
							},
							({ count }) => quantity === count,
						)
						.with(
							{
								type: "range",
							},
							({ min, max }) =>
								(min === undefined || quantity >= min) &&
								(max === undefined || quantity <= max),
						)
						.exhaustive();
				}),
		)
		.exhaustive();
});

const evaluateRuleSetFx = Effect.fnUntraced(function* ({
	ruleSet,
	...context
}: evaluateConditionFx.Props & {
	readonly runtime: RuntimeSchema.Type;
	readonly ruleSet: RuleSetSchema.Type;
}) {
	let first: evaluateConditionFx.Result | undefined;
	for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
		const observed = yield* evaluatePrimitiveFx({
			...context,
			ruleSetUid: ruleSet.uid,
			ruleIndex,
			rule,
		});
		const hintField = observed ? "hintTrue" : "hintFalse";
		const hint = rule[hintField];
		const result: evaluateConditionFx.Result = {
			active: rule.not ? !observed : observed,
			ruleSetUid: ruleSet.uid,
			ruleIndex,
			hintField,
			...(hint === undefined
				? {}
				: {
						hint,
					}),
		};
		first ??= result;
		if (!result.active) return result;
	}
	if (first === undefined)
		return yield* new ConditionEvaluationError({
			ownerItemUid: context.definitions.uid,
			conditionUid: context.conditionUid,
			ruleSetUid: ruleSet.uid,
			reason: "empty-ruleset",
		});
	return first;
});

/** Preflight every alternative, then select one explanation from a single immutable Runtime. */
export const evaluateConditionFx = Effect.fn("evaluateConditionFx")(function* ({
	conditionUid,
	definitions,
	origin,
	subjectItemId,
	contextRuntime,
}: evaluateConditionFx.Props) {
	const condition = definitions.conditions.find(({ uid }) => uid === conditionUid);
	if (condition === undefined)
		return yield* new ConditionEvaluationError({
			ownerItemUid: definitions.uid,
			conditionUid,
			reason: "missing-condition",
		});
	const runtime = yield* readRuntimeFx();
	const alternatives: {
		readonly ruleSet: RuleSetSchema.Type;
		readonly not: boolean;
	}[] = [];
	let originValidated = false;
	let subjectValidated = false;
	for (const reference of condition.ruleSets) {
		const ruleSet = definitions.ruleSets.find(({ uid }) => uid === reference.ruleSetUid);
		if (ruleSet === undefined)
			return yield* new ConditionEvaluationError({
				ownerItemUid: definitions.uid,
				conditionUid,
				ruleSetUid: reference.ruleSetUid,
				reason: "missing-ruleset",
			});
		if (ruleSet.rules.length === 0)
			return yield* new ConditionEvaluationError({
				ownerItemUid: definitions.uid,
				conditionUid,
				ruleSetUid: ruleSet.uid,
				reason: "empty-ruleset",
			});
		for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
			const query = match(rule)
				.with(
					{
						type: P.union("exists", "count", "range"),
					},
					({ query }) => query,
				)
				.otherwise(() => undefined);
			if (query !== undefined)
				yield* resolveItemFx({
					itemUid: query.selector.itemUid,
				});
			const spatial = match(rule)
				.with(
					{
						type: P.union("exists", "count", "range", "illumination"),
					},
					() => true,
				)
				.otherwise(() => false);
			if (spatial && !originValidated) {
				if (origin === undefined)
					return yield* new ConditionEvaluationError({
						ownerItemUid: definitions.uid,
						conditionUid,
						ruleSetUid: ruleSet.uid,
						ruleIndex,
						reason: "missing-origin",
					});
				const geometry = yield* readBoardGeometryFx({
					runtime: contextRuntime ?? runtime,
					space: origin.space,
				});
				if (
					!isSpaceCellFn({
						geometry,
						position: origin.position,
					})
				)
					return yield* new ConditionEvaluationError({
						ownerItemUid: definitions.uid,
						conditionUid,
						ruleSetUid: ruleSet.uid,
						ruleIndex,
						reason: "invalid-origin",
					});
				originValidated = true;
			}
			if (rule.type === "in-stack" && !subjectValidated) {
				if (subjectItemId === undefined)
					return yield* new ConditionEvaluationError({
						ownerItemUid: definitions.uid,
						conditionUid,
						ruleSetUid: ruleSet.uid,
						ruleIndex,
						reason: "missing-subject",
					});
				yield* readRuntimeItemByIdFx({
					itemId: subjectItemId,
					runtime: contextRuntime ?? runtime,
				});
				subjectValidated = true;
			}
		}
		alternatives.push({
			ruleSet,
			not: reference.not,
		});
	}
	let first: evaluateConditionFx.Result | undefined;
	for (const { ruleSet, not } of alternatives) {
		const evaluated = yield* evaluateRuleSetFx({
			conditionUid,
			definitions,
			ruleSet,
			origin,
			subjectItemId,
			runtime,
			contextRuntime,
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
		);
		const result = {
			...evaluated,
			active: not ? !evaluated.active : evaluated.active,
		};
		first ??= result;
		if (result.active) return result;
	}
	if (first === undefined)
		return yield* new ConditionEvaluationError({
			ownerItemUid: definitions.uid,
			conditionUid,
			reason: "empty-condition",
		});
	return first;
});
