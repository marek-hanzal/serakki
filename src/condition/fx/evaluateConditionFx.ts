import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readAtmosphereCyclePositionFn } from "~/atmosphere/fn/readAtmosphereCyclePositionFn";
import { readGameTimeFn } from "~/game-time/fn/readGameTimeFn";
import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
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
import { compareLightColorFn } from "~/lighting/fn/compareLightColorFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import type { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import { evaluateCounterRuleFx } from "~/counter/fx/evaluateCounterRuleFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { matchesPatternFn } from "~/rule/fn/matchesPatternFn";

export namespace evaluateConditionFx {
	export interface Props {
		readonly conditionUid: IdSchema.Type;
		readonly definitions: ConditionDefinitions;
		readonly origin?: BoardLocationSchema.Type;
		readonly subjectItemId?: IdSchema.Type;
		/** Pre-effect context may contain a newborn origin/subject absent from the pinned facts. */
		readonly contextRuntime?: RuntimeSchema.Type;
		readonly subject?: RuntimeItemSchema.Type;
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

const readTimeFactLightingFx = Effect.fnUntraced(function* (
	context: Pick<RuleContext, "definitions" | "conditionUid" | "ruleSetUid" | "ruleIndex">,
	atmosphereUid: IdSchema.Type,
) {
	const config = yield* GameConfigFx;
	const atmosphere = config.atmospheres.find(({ uid }) => uid === atmosphereUid);
	if (atmosphere === undefined)
		return yield* new ConditionEvaluationError({
			definitionsUid: context.definitions.uid,
			conditionUid: context.conditionUid,
			ruleSetUid: context.ruleSetUid,
			ruleIndex: context.ruleIndex,
			atmosphereUid,
			reason: "missing-atmosphere",
		});
	return atmosphere.lighting;
});

const evaluatePrimitiveFx = Effect.fnUntraced(function* ({
	rule,
	definitions,
	origin,
	subjectItemId,
	runtime,
	contextRuntime,
	subject,
	conditionUid,
	ruleSetUid,
	ruleIndex,
}: RuleContext & {
	readonly rule: RuleSchema.Type;
}) {
	const invalidOriginFn = () =>
		new ConditionEvaluationError({
			definitionsUid: definitions.uid,
			conditionUid,
			ruleSetUid,
			ruleIndex,
			reason: "invalid-origin",
		});
	return yield* match(rule)
		.with(
			{
				type: "in-space",
			},
			({ spaceUid }) =>
				Effect.gen(function* () {
					if (origin === undefined)
						return yield* new ConditionEvaluationError({
							definitionsUid: definitions.uid,
							conditionUid,
							ruleSetUid,
							ruleIndex,
							reason: "missing-origin",
						});
					// Context owns the admitted instance's active definition, even after a reset.
					return (
						(contextRuntime ?? runtime).spaceUidByInstance[origin.space] === spaceUid
					);
				}),
		)
		.with(
			{
				type: "counter",
			},
			(rule) =>
				evaluateCounterRuleFx({
					rule,
					runtime,
					contextRuntime,
					subject,
					subjectItemId,
					origin,
				}).pipe(
					Effect.catchTag("CounterEvaluationError", (error) =>
						Effect.fail(
							new ConditionEvaluationError({
								definitionsUid: definitions.uid,
								conditionUid,
								ruleSetUid,
								ruleIndex,
								counterUid: rule.counterUid,
								reason: match(error.reason)
									.with("missing-origin", () => "missing-origin" as const)
									.with("missing-subject", () => "missing-subject" as const)
									.otherwise(() => "missing-counter" as const),
							}),
						),
					),
				),
		)
		.with(
			{
				type: "constant",
			},
			({ value }) => Effect.succeed(value),
		)
		.with(
			{
				type: "time-fact",
			},
			({ atmosphereUid, fact }) =>
				Effect.gen(function* () {
					const lighting = yield* readTimeFactLightingFx(
						{
							definitions,
							conditionUid,
							ruleSetUid,
							ruleIndex,
						},
						atmosphereUid,
					);
					return match(lighting)
						.with(
							{
								type: "cycle",
							},
							({ timing }) => {
								// Shared cycle projection is intentionally best effort at floating-point boundaries.
								const { period, phase } = readGameTimeFn(
									readAtmosphereCyclePositionFn(timing, runtime.time),
								);
								return fact === period || fact === phase;
							},
						)
						.otherwise(() => false);
				}),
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
							definitionsUid: definitions.uid,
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
				type: "pattern",
			},
			({ cells }) =>
				origin === undefined
					? Effect.fail(
							new ConditionEvaluationError({
								definitionsUid: definitions.uid,
								conditionUid,
								ruleSetUid,
								ruleIndex,
								reason: "missing-origin",
							}),
						)
					: Effect.succeed(
							matchesPatternFn({
								cells,
								origin,
								items: runtime.items,
							}),
						),
		)
		.with(
			{
				type: P.union("illumination", "light-color"),
			},
			(rule) =>
				Effect.gen(function* () {
					if (origin === undefined)
						return yield* new ConditionEvaluationError({
							definitionsUid: definitions.uid,
							conditionUid,
							ruleSetUid,
							ruleIndex,
							reason: "missing-origin",
						});
					const { illuminance, total } = yield* readTileLightingFx(
						origin,
						contextRuntime,
					).pipe(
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
					return match(rule)
						.with(
							{
								type: "illumination",
							},
							({ min, max }) =>
								(min === undefined || illuminance >= min) &&
								(max === undefined || illuminance <= max),
						)
						.with(
							{
								type: "light-color",
							},
							({ color, tolerance }) =>
								compareLightColorFn({
									total,
									color,
									tolerance,
								}).accepted,
						)
						.exhaustive();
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
							definitionsUid: definitions.uid,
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
			definitionsUid: context.definitions.uid,
			conditionUid: context.conditionUid,
			ruleSetUid: ruleSet.uid,
			reason: "empty-ruleset",
		});
	return first;
});

/** Context admission is independent of boolean short-circuiting. */
const assertRuleOriginFx = Effect.fnUntraced(function* (context: RuleContext) {
	const failFn = (reason: "missing-origin" | "invalid-origin") =>
		new ConditionEvaluationError({
			definitionsUid: context.definitions.uid,
			conditionUid: context.conditionUid,
			ruleSetUid: context.ruleSetUid,
			ruleIndex: context.ruleIndex,
			reason,
		});
	const { origin } = context;
	if (origin === undefined) return yield* failFn("missing-origin");
	const geometry = yield* readBoardGeometryFx({
		runtime: context.contextRuntime ?? context.runtime,
		space: origin.space,
	});
	if (
		!isSpaceCellFn({
			geometry,
			position: origin.position,
		})
	)
		return yield* failFn("invalid-origin");
});

const assertCounterContextFx = Effect.fnUntraced(function* (
	context: RuleContext,
	rule: CounterRuleSchema.Type,
) {
	const subject = match(rule.target)
		.with(
			{
				type: "self",
			},
			() =>
				context.subject ??
				context.runtime.items.find((item) => item.id === context.subjectItemId) ??
				context.contextRuntime?.items.find((item) => item.id === context.subjectItemId),
		)
		.with(
			{
				type: "query",
			},
			() => undefined,
		)
		.exhaustive();
	const definition = yield* match(rule.target)
		.with(
			{
				type: "self",
			},
			() => Effect.succeed(subject?.item),
		)
		.with(
			{
				type: "query",
			},
			({ query }) =>
				resolveItemFx({
					itemUid: query.selector.itemUid,
				}),
		)
		.exhaustive();
	const present =
		definition?.counters?.some((counter) => counter.uid === rule.counterUid) &&
		(rule.target.type !== "self" || Object.hasOwn(subject?.counters ?? {}, rule.counterUid));
	if (definition === undefined || !present)
		return yield* new ConditionEvaluationError({
			definitionsUid: context.definitions.uid,
			conditionUid: context.conditionUid,
			ruleSetUid: context.ruleSetUid,
			ruleIndex: context.ruleIndex,
			counterUid: rule.counterUid,
			reason: definition === undefined ? "missing-subject" : "missing-counter",
		});
});

/** Preflight every alternative, then select one explanation from a single immutable Runtime. */
export const evaluateConditionFx = Effect.fn("evaluateConditionFx")(function* ({
	conditionUid,
	definitions,
	origin,
	subjectItemId,
	contextRuntime,
	subject,
}: evaluateConditionFx.Props) {
	if (subject !== undefined && subject.id !== subjectItemId)
		return yield* new ConditionEvaluationError({
			definitionsUid: definitions.uid,
			conditionUid,
			reason: "invalid-subject",
		});
	const condition = definitions.conditions.find(({ uid }) => uid === conditionUid);
	if (condition === undefined)
		return yield* new ConditionEvaluationError({
			definitionsUid: definitions.uid,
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
				definitionsUid: definitions.uid,
				conditionUid,
				ruleSetUid: reference.ruleSetUid,
				reason: "missing-ruleset",
			});
		if (ruleSet.rules.length === 0)
			return yield* new ConditionEvaluationError({
				definitionsUid: definitions.uid,
				conditionUid,
				ruleSetUid: ruleSet.uid,
				reason: "empty-ruleset",
			});
		for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
			const query = match(rule)
				.with(
					{
						type: "counter",
						target: {
							type: "query",
						},
					},
					({ target }) => target.query,
				)
				.with(
					{
						type: P.union("exists", "count", "range"),
					},
					({ query }) => query,
				)
				.otherwise(() => undefined);
			const selectors = match(rule)
				.with(
					{
						type: "pattern",
					},
					({ cells }) =>
						cells.flatMap(({ expect }) =>
							match(expect)
								.with(P.union("empty", "occupied"), () => [])
								.otherwise((selector) => [
									selector,
								]),
						),
				)
				.otherwise(() =>
					query === undefined
						? []
						: [
								query.selector,
							],
				);
			for (const selector of selectors)
				yield* match(selector)
					.with(
						{
							type: "item",
						},
						({ itemUid }) =>
							resolveItemFx({
								itemUid,
							}),
					)
					.with(
						{
							type: "group",
						},
						({ group }) =>
							Effect.gen(function* () {
								const config = yield* GameConfigFx;
								if (
									[
										...config.itemById.values(),
									].some((item) => item.groups?.includes(group))
								)
									return;
								return yield* new ConditionEvaluationError({
									definitionsUid: definitions.uid,
									conditionUid,
									ruleSetUid: ruleSet.uid,
									ruleIndex,
									group,
									reason: "missing-group",
								});
							}),
					)
					.exhaustive();
			const spatial = match(rule)
				.with(
					{
						type: "counter",
						target: {
							type: "query",
						},
					},
					() => true,
				)
				.with(
					{
						type: P.union(
							"exists",
							"count",
							"range",
							"illumination",
							"light-color",
							"pattern",
							"in-space",
						),
					},
					() => true,
				)
				.otherwise(() => false);
			const context: RuleContext = {
				conditionUid,
				definitions,
				origin,
				subjectItemId,
				contextRuntime,
				subject,
				runtime,
				ruleSetUid: ruleSet.uid,
				ruleIndex,
			};
			yield* match(rule)
				.with(
					{
						type: "in-space",
					},
					({ spaceUid }) =>
						Effect.gen(function* () {
							const config = yield* GameConfigFx;
							if (!config.spaces.some(({ uid }) => uid === spaceUid))
								return yield* new ConditionEvaluationError({
									definitionsUid: definitions.uid,
									conditionUid,
									ruleSetUid: ruleSet.uid,
									ruleIndex,
									spaceUid,
									reason: "missing-space",
								});
						}),
				)
				.with(
					{
						type: "time-fact",
					},
					({ atmosphereUid }) => readTimeFactLightingFx(context, atmosphereUid),
				)
				.otherwise(() => Effect.void);
			if (spatial && !originValidated) {
				yield* assertRuleOriginFx(context);
				originValidated = true;
			}
			if (
				isMatching(
					{
						type: "counter",
					},
					rule,
				)
			)
				yield* assertCounterContextFx(context, rule);
			if (
				isMatching(
					{
						type: "in-stack",
					},
					rule,
				) &&
				!subjectValidated
			) {
				if (subjectItemId === undefined)
					return yield* new ConditionEvaluationError({
						definitionsUid: definitions.uid,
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
			subject,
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
			definitionsUid: definitions.uid,
			conditionUid,
			reason: "empty-condition",
		});
	return first;
});
