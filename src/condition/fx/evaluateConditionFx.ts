import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";
import { readAtmosphereTimelineSegmentFn } from "~/atmosphere/fn/readAtmosphereTimelineSegmentFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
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
import { matchesItemQueryRangeFx } from "~/item-query/fx/matchesItemQueryRangeFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { readTileLightingFx } from "~/lighting/fx/readTileLightingFx";
import { compareLightColorFn } from "~/lighting/fn/compareLightColorFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { ConditionResult } from "~/condition/type/ConditionResult";
import { compileConditionFn } from "~/condition/fn/compileConditionFn";
import { ConditionPlansFx } from "~/condition/context/ConditionPlansFx";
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
		/** Gameplay callers can stop as soon as the boolean is decided. */
		readonly explain?: boolean;
	}

	export type Error = ConditionEvaluationError | ItemNotFoundError | SpaceNotFoundError;

	export type Result = ConditionResult;
}

interface RuleContext extends evaluateConditionFx.Props {
	readonly runtime: RuntimeSchema.Type;
	readonly ruleSetUid?: IdSchema.Type;
	readonly ruleIndex: number;
}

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
		case "atmosphere-point": {
			const space =
				rule.space.type === "origin"
					? origin?.space
					: readSpaceInstanceIdFn({
							spaceUid: rule.space.spaceUid,
						});
			if (space === undefined)
				return yield* new ConditionEvaluationError({
					definitionsUid: definitions.uid,
					conditionUid,
					ruleSetUid,
					ruleIndex,
					reason: "missing-origin",
				});
			const spaceRuntime = contextRuntime ?? runtime;
			if (spaceRuntime.spaceUidByInstance[space] === undefined) return false;
			const config = yield* GameConfigFx;
			const environment = readSpaceAtmosphereFn({
				config,
				runtime: spaceRuntime,
				space,
			});
			if (
				environment.atmosphereUid !== rule.atmosphereUid ||
				environment.transition !== undefined
			)
				return false;
			const { point, blend } = readAtmosphereTimelineSegmentFn(
				environment.lighting,
				runtime.time,
			);
			return blend === undefined && point?.uid === rule.pointUid;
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
				return yield* matchesItemQueryRangeFx({
					origin,
					runtime,
					query: rule.query,
					min: rule.min,
					max: rule.max,
				});
			});
		default:
			throw new NonExhaustiveError(rule satisfies never);
	}
});

interface Frame {
	readonly group: compileConditionFn.GroupStep;
	first?: compileConditionFn.RuleStep;
	failure?: compileConditionFn.RuleStep;
}

/** Passes select the deciding Rule, failures prefer the first relevant authored hint. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The step cursor and group stack jointly own short-circuiting and selection of the authored Rule witness. Keep their updates in one interpreter loop.
const runConditionFx = Effect.fnUntraced(function* (
	steps: readonly compileConditionFn.Step[],
	context: evaluateConditionFx.Props & {
		readonly runtime: RuntimeSchema.Type;
	},
) {
	const explain = context.explain ?? true;
	const frames: Frame[] = [];
	let pc = 0;
	while (pc < steps.length) {
		const step = steps[pc++];
		if (step.type === "group") {
			frames.push({
				group: step,
			});
			continue;
		}
		let active =
			step.inverted !==
			(yield* evaluatePrimitiveFx({
				...context,
				rule: step.rule,
				ruleSetUid: step.ruleSetUid,
				ruleIndex: step.ruleIndex,
			}));
		let witness = step;
		let frame = frames.at(-1);
		while (frame !== undefined) {
			const { group } = frame;
			frame.first ??= witness;
			if (
				!active &&
				(frame.failure === undefined ||
					(frame.failure.rule.hint === undefined && witness.rule.hint !== undefined))
			)
				frame.failure = witness;
			const done =
				group.operator === "and"
					? frame.failure !== undefined &&
						(!explain || frame.failure.rule.hint !== undefined || pc > group.lastHint)
					: active;
			if (!done && pc < group.end) break;
			if (done) pc = group.end;
			if (group.operator === "and") {
				active = frame.failure === undefined;
				witness = frame.failure ?? frame.first;
			} else if (!active) {
				witness = frame.failure ?? frame.first;
			}
			frames.pop();
			frame = frames.at(-1);
		}
		if (frame === undefined) {
			const hint = !active && explain ? witness.rule.hint : undefined;
			return {
				active,
				conditionUid: context.conditionUid,
				...(witness.ruleSetUid === undefined
					? {}
					: {
							ruleSetUid: witness.ruleSetUid,
						}),
				ruleIndex: witness.ruleIndex,
				...(hint === undefined
					? {}
					: {
							hint,
						}),
			} satisfies ConditionResult;
		}
	}
	return yield* new ConditionEvaluationError({
		definitionsUid: context.definitions.uid,
		conditionUid: context.conditionUid,
		reason: "empty-condition",
	});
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
			({ itemUid }) =>
				resolveItemFx({
					itemUid,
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
	explain,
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
	const root = condition.root;
	const plans =
		root.type === "group"
			? Option.getOrUndefined(yield* Effect.serviceOption(ConditionPlansFx))
			: undefined;
	const steps: readonly compileConditionFn.Step[] =
		root.type === "group"
			? (plans?.get(root) ?? compileConditionFn(root))
			: [
					{
						type: "rule",
						rule: root,
						ruleIndex: 0,
						inverted: root.not ?? false,
					},
				];
	let originValidated = false;
	for (const [index, step] of steps.entries()) {
		if (step.type === "group") {
			if (step.end === index + 1)
				return yield* new ConditionEvaluationError({
					definitionsUid: definitions.uid,
					conditionUid,
					ruleSetUid: step.uid,
					reason: "empty-ruleset",
				});
			continue;
		}
		const { rule, ruleSetUid, ruleIndex } = step;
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
						yield* resolveItemFx({
							itemUid: rule.target.itemUid,
						});
						selectors = [];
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
			case "atmosphere-point":
				selectors = [];
				spatial = rule.space.type === "origin";
				break;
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
							ruleSetUid,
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
			ruleSetUid,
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
							ruleSetUid,
							ruleIndex,
							spaceUid,
							reason: "missing-space",
						});
				});
				break;
			}
			case "atmosphere-point":
				yield* Effect.gen(function* () {
					const config = yield* GameConfigFx;
					const { atmosphereUid, pointUid } = rule;
					const spaceUid = rule.space.type === "space" ? rule.space.spaceUid : undefined;
					const atmosphere = config.atmospheres.find(({ uid }) => uid === atmosphereUid);
					let issue: ConditionEvaluationError["reason"] | undefined;
					if (
						spaceUid !== undefined &&
						!config.spaces.some(({ uid }) => uid === spaceUid)
					)
						issue = "missing-space";
					else if (atmosphere === undefined) issue = "missing-atmosphere";
					else if (!atmosphere.lighting.frames.some(({ uid }) => uid === pointUid))
						issue = "missing-atmosphere-point";
					if (issue !== undefined)
						return yield* new ConditionEvaluationError({
							definitionsUid: definitions.uid,
							conditionUid,
							ruleSetUid,
							ruleIndex,
							spaceUid,
							atmosphereUid,
							pointUid,
							reason: issue,
						});
				});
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
	return yield* runConditionFx(steps, {
		conditionUid,
		definitions,
		origin,
		subjectItemId,
		contextRuntime,
		subject,
		runtime,
		explain,
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
