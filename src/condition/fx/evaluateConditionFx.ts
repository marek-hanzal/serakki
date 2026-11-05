import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readAtmosphereCyclePositionFn } from "~/atmosphere/fn/readAtmosphereCyclePositionFn";
import { readGameTimeFn } from "~/game-time/fn/readGameTimeFn";
import { Effect, Option } from "effect";
import { match, NonExhaustiveError, P } from "ts-pattern";
import { z } from "zod";
import { ConditionEvaluationError } from "~/condition/error/ConditionEvaluationError";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { readTileLightingFx } from "~/lighting/fx/readTileLightingFx";
import { compareLightColorFn } from "~/lighting/fn/compareLightColorFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { ConditionResult } from "~/condition/type/ConditionResult";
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

	export type Result = ConditionResult;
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
	// biome-ignore lint/plugin/no-switch: Profiled Condition hot path: avoid ts-pattern dispatch allocation for every primitive.
	switch (rule.type) {
		case "in-space": {
			const { spaceUid } = rule;
			return yield* Effect.gen(function* () {
				if (origin === undefined)
					return yield* new ConditionEvaluationError({
						definitionsUid: definitions.uid,
						conditionUid,
						ruleSetUid,
						ruleIndex,
						reason: "missing-origin",
					});
				// Context owns the admitted instance's active definition, even after a reset.
				return (contextRuntime ?? runtime).spaceUidByInstance[origin.space] === spaceUid;
			});
		}
		case "counter":
			return yield* evaluateCounterRuleFx({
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
			);
		case "time-fact": {
			const { atmosphereUid, fact } = rule;
			return yield* Effect.gen(function* () {
				const lighting = yield* readTimeFactLightingFx(
					{
						definitions,
						conditionUid,
						ruleSetUid,
						ruleIndex,
					},
					atmosphereUid,
				);
				// biome-ignore lint/plugin/no-switch: Profiled Condition hot path: avoid a second matcher allocation for each time fact.
				switch (lighting.type) {
					case "cycle": {
						// Shared cycle projection is intentionally best effort at floating-point boundaries.
						const { period, phase } = readGameTimeFn(
							readAtmosphereCyclePositionFn(lighting.timing, runtime.time),
						);
						return fact === period || fact === phase;
					}
					case "off":
					case "fixed":
						return false;
					default:
						throw new NonExhaustiveError(lighting satisfies never);
				}
			});
		}
		case "time": {
			const { min, max } = rule;
			return yield* Effect.succeed(
				min <= max
					? runtime.time >= min && runtime.time <= max
					: runtime.time >= min || runtime.time <= max,
			);
		}
		case "pattern":
			return yield* origin === undefined
				? Effect.fail(
						new ConditionEvaluationError({
							definitionsUid: definitions.uid,
							conditionUid,
							ruleSetUid,
							ruleIndex,
							reason: "missing-origin",
						}),
					)
				: Effect.gen(function* () {
						const prepared = Option.getOrUndefined(
							yield* Effect.serviceOption(ItemQueryCandidatesFx),
						);
						return matchesPatternFn({
							cells: rule.cells,
							origin,
							items:
								prepared?.runtime === runtime
									? yield* prepared.readNearbyBoardFx(origin)
									: runtime.items,
						});
					});
		case "illumination":
		case "light-color":
			return yield* Effect.gen(function* () {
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
				// biome-ignore lint/plugin/no-switch: Profiled Condition hot path: keep the light comparison free of matcher allocation.
				switch (rule.type) {
					case "illumination":
						return (
							(rule.min === undefined || illuminance >= rule.min) &&
							(rule.max === undefined || illuminance <= rule.max)
						);
					case "light-color":
						return compareLightColorFn({
							total,
							color: rule.color,
							tolerance: rule.tolerance,
						}).accepted;
					default:
						throw new NonExhaustiveError(rule satisfies never);
				}
			});
		case "range":
			return yield* Effect.gen(function* () {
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
				return (
					(rule.min === undefined || quantity >= rule.min) &&
					(rule.max === undefined || quantity <= rule.max)
				);
			});
		default:
			throw new NonExhaustiveError(rule satisfies never);
	}
});

/** A failed group selects the first authored blocking Rule with a hint. NOT reverses which
 * primitive results explain failure; a passing group never publishes positive hints.
 */
const evaluateRuleSetFx = Effect.fnUntraced(function* ({
	ruleSet,
	...context
}: evaluateConditionFx.Props & {
	readonly runtime: RuntimeSchema.Type;
	readonly ruleSet: RuleSetSchema.Type;
}) {
	let first: evaluateConditionFx.Result | undefined;
	let firstHint: evaluateConditionFx.Result | undefined;
	let failure: evaluateConditionFx.Result | undefined;
	const lastHintIndex = ruleSet.rules.findLastIndex(({ hint }) => hint !== undefined);
	for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
		const observed = yield* evaluatePrimitiveFx({
			...context,
			ruleSetUid: ruleSet.uid,
			ruleIndex,
			rule,
		});
		const result: evaluateConditionFx.Result = {
			active: rule.not ? !observed : observed,
			ruleSetUid: ruleSet.uid,
			ruleIndex,
			...(rule.hint === undefined
				? {}
				: {
						hint: rule.hint,
					}),
		};
		first ??= result;
		if (result.hint !== undefined) firstHint ??= result;
		if (!result.active) {
			if (ruleSet.not)
				return {
					active: true,
					ruleSetUid: result.ruleSetUid,
					ruleIndex: result.ruleIndex,
				};
			failure ??= result;
			if (result.hint !== undefined) return result;
		}
		// Once no later Rule can explain this failed AND, retain ordinary short-circuiting.
		if (failure !== undefined && ruleIndex >= lastHintIndex) return failure;
	}
	if (first === undefined)
		return yield* new ConditionEvaluationError({
			definitionsUid: context.definitions.uid,
			conditionUid: context.conditionUid,
			ruleSetUid: ruleSet.uid,
			reason: "empty-ruleset",
		});
	if (ruleSet.not)
		return {
			...(firstHint ?? first),
			active: false,
		};
	if (failure !== undefined) return failure;
	return {
		active: true,
		ruleSetUid: first.ruleSetUid,
		ruleIndex: first.ruleIndex,
	};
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
	const subjectItemId = context.subjectItemId;
	const runtimeItemIndex =
		rule.target.type === "self" && context.subject === undefined && subjectItemId !== undefined
			? Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx))
			: undefined;
	const subject = match(rule.target)
		.with(
			{
				type: "self",
			},
			() => {
				if (context.subject !== undefined) return context.subject;
				if (runtimeItemIndex === undefined || subjectItemId === undefined)
					return (
						context.runtime.items.find((item) => item.id === subjectItemId) ??
						context.contextRuntime?.items.find((item) => item.id === subjectItemId)
					);
				const pinned =
					context.runtime.items[
						runtimeItemIndex.findSlotFn(context.runtime.items, subjectItemId)
					];
				if (pinned !== undefined || context.contextRuntime === undefined) return pinned;
				return context.contextRuntime.items[
					runtimeItemIndex.findSlotFn(context.contextRuntime.items, subjectItemId)
				];
			},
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
	return subject;
});

/** Preflight every alternative, then select one explanation from a single immutable Runtime. */
export const evaluateConditionFx = Effect.fnUntraced(function* ({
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
	let originValidated = false;
	for (const ruleSet of condition.ruleSets) {
		if (ruleSet.rules.length === 0)
			return yield* new ConditionEvaluationError({
				definitionsUid: definitions.uid,
				conditionUid,
				ruleSetUid: ruleSet.uid,
				reason: "empty-ruleset",
			});
		for (const [ruleIndex, rule] of ruleSet.rules.entries()) {
			let selectors: readonly SelectorSchema.Type[];
			let spatial: boolean;
			// biome-ignore lint/plugin/no-switch: Profiled Condition preflight: one dispatch replaces repeated selector and spatial pattern probes.
			switch (rule.type) {
				case "counter":
					// biome-ignore lint/plugin/no-switch: Profiled Condition preflight: narrow the real Counter target without allocating another matcher.
					switch (rule.target.type) {
						case "self":
							selectors = [];
							spatial = false;
							break;
						case "query":
							selectors = [
								rule.target.query.selector,
							];
							spatial = true;
							break;
						default:
							throw new NonExhaustiveError(rule.target satisfies never);
					}
					break;
				case "range":
					selectors = [
						rule.query.selector,
					];
					spatial = true;
					break;
				case "pattern":
					selectors = rule.cells.flatMap(({ expect }) =>
						match(expect)
							.with(P.union("empty", "occupied"), () => [])
							.otherwise((selector) => [
								selector,
							]),
					);
					spatial = true;
					break;
				case "illumination":
				case "light-color":
				case "in-space":
					selectors = [];
					spatial = true;
					break;
				case "time-fact":
				case "time":
					selectors = [];
					spatial = false;
					break;
				default:
					throw new NonExhaustiveError(rule satisfies never);
			}
			for (const selector of selectors) {
				// biome-ignore lint/plugin/no-switch: Profiled Condition preflight: selectors are admitted without per-selector matcher allocation.
				switch (selector.type) {
					case "any":
						break;
					case "item":
						yield* resolveItemFx({
							itemUid: selector.itemUid,
						});
						break;
					case "group": {
						const { group } = selector;
						yield* Effect.gen(function* () {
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
						});
						break;
					}
					default:
						throw new NonExhaustiveError(selector satisfies never);
				}
			}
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
			// biome-ignore lint/plugin/no-switch: Profiled Condition preflight: avoid pattern probes on every rule while retaining reference-admission effects.
			switch (rule.type) {
				case "in-space": {
					const { spaceUid } = rule;
					yield* Effect.gen(function* () {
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
					});
					break;
				}
				case "time-fact":
					yield* readTimeFactLightingFx(context, rule.atmosphereUid);
					break;
				case "counter":
				case "time":
				case "pattern":
				case "illumination":
				case "light-color":
				case "range":
					yield* Effect.void;
					break;
				default:
					throw new NonExhaustiveError(rule satisfies never);
			}
			if (spatial && !originValidated) {
				yield* assertRuleOriginFx(context);
				originValidated = true;
			}
			if (rule.type === "counter") {
				const admittedSubject = yield* assertCounterContextFx(context, rule);
				// Self admission and evaluation share this exact immutable snapshot.
				// Keep its first resolved subject instead of searching the world again.
				subject ??= admittedSubject;
			}
		}
	}
	let first: evaluateConditionFx.Result | undefined;
	for (const ruleSet of condition.ruleSets) {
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
		first ??= evaluated;
		if (evaluated.active) return evaluated;
		if (first.hint === undefined && evaluated.hint !== undefined) first = evaluated;
	}
	if (first === undefined)
		return yield* new ConditionEvaluationError({
			definitionsUid: definitions.uid,
			conditionUid,
			reason: "empty-condition",
		});
	return first;
});
