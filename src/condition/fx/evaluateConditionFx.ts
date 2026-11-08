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
import { matchesItemQueryRangeFx } from "~/item-query/fx/matchesItemQueryRangeFx";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { readTileLightingFx } from "~/lighting/fx/readTileLightingFx";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { ConditionResult } from "~/condition/type/ConditionResult";
import { compileConditionFn } from "~/condition/fn/compileConditionFn";
import { ConditionPlansFx } from "~/condition/context/ConditionPlansFx";
import { ItemNotFoundError } from "~/item-resolution/error/ItemNotFoundError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { HasCounterRuleSchema } from "~/counter/schema/HasCounterRuleSchema";
import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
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
	switch (rule.type) {
		case "has-counter":
			return Object.hasOwn(subject?.counters ?? {}, rule.counterUid);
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
		case "counter": {
			const value = subject?.counters?.[rule.counterUid]?.value;
			if (value === undefined)
				return yield* new ConditionEvaluationError({
					definitionsUid: definitions.uid,
					conditionUid,
					ruleSetUid,
					ruleIndex,
					counterUid: rule.counterUid,
					reason: "missing-counter",
				});
			return (
				(rule.min === undefined ||
					(rule.minInclusive ? value >= rule.min : value > rule.min)) &&
				(rule.max === undefined ||
					(rule.maxInclusive ? value <= rule.max : value < rule.max))
			);
		}
		case "atmosphere-phase": {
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
			if (environment.atmosphereUid !== rule.atmosphereUid) return false;
			if (rule.phaseUid === undefined) return true;
			const { phase } = readAtmosphereTimelineSegmentFn(environment.lighting, runtime.time);
			return phase?.uid === rule.phaseUid;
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
			return yield* Effect.gen(function* () {
				if (origin === undefined)
					return yield* new ConditionEvaluationError({
						definitionsUid: definitions.uid,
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
					(rule.min === undefined || illuminance >= rule.min) &&
					(rule.max === undefined || illuminance <= rule.max)
				);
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
	rule: CounterRuleSchema.Type | HasCounterRuleSchema.Type,
) {
	const { subjectItemId, runtime, contextRuntime } = context;
	let subject = context.subject;
	if (subject === undefined && subjectItemId !== undefined) {
		const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
		const findSubjectFn = (snapshot: RuntimeSchema.Type) =>
			index === undefined
				? snapshot.items.find(({ id }) => id === subjectItemId)
				: snapshot.items[index.findSlotFn(snapshot.items, subjectItemId)];
		subject =
			findSubjectFn(runtime) ??
			(contextRuntime === undefined ? undefined : findSubjectFn(contextRuntime));
	}
	if (subject === undefined)
		return yield* new ConditionEvaluationError({
			definitionsUid: context.definitions.uid,
			conditionUid: context.conditionUid,
			ruleSetUid: context.ruleSetUid,
			ruleIndex: context.ruleIndex,
			counterUid: rule.counterUid,
			reason: "missing-subject",
		});
	const config = yield* GameConfigFx;
	if (!config.counters.some(({ uid }) => uid === rule.counterUid))
		return yield* new ConditionEvaluationError({
			definitionsUid: context.definitions.uid,
			conditionUid: context.conditionUid,
			counterUid: rule.counterUid,
			ruleSetUid: context.ruleSetUid,
			ruleIndex: context.ruleIndex,
			reason: "missing-counter",
		});
	return subject;
});

/** Replay ordered definition/context admission, then explain against one immutable Runtime. */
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
	const config = yield* GameConfigFx;
	const plans = Option.getOrUndefined(yield* Effect.serviceOption(ConditionPlansFx));
	const plan =
		(plans?.config === config ? plans.byRoot.get(condition.root) : undefined) ??
		compileConditionFn({
			root: condition.root,
			config,
		});
	for (const check of plan.admission) {
		if (check.type === "item-error")
			return yield* new ItemNotFoundError({
				itemUid: check.itemUid,
			});
		if (check.type === "condition-error")
			return yield* new ConditionEvaluationError({
				definitionsUid: definitions.uid,
				conditionUid,
				...check.issue,
			});
		const context: RuleContext = {
			conditionUid,
			definitions,
			origin,
			subjectItemId,
			contextRuntime,
			subject,
			runtime,
			ruleSetUid: check.ruleSetUid,
			ruleIndex: check.ruleIndex,
		};
		if (check.type === "origin") {
			yield* assertRuleOriginFx(context);
		} else {
			const admittedSubject = yield* assertCounterContextFx(context, check.rule);
			// Self admission and evaluation share this exact immutable snapshot.
			// Keep its first resolved subject instead of searching the world again.
			subject ??= admittedSubject;
		}
	}
	// Availability belongs to the whole Condition, outside its boolean expression and NOT.
	for (const step of plan.steps) {
		if (
			step.type !== "rule" ||
			(step.rule.type !== "counter" && step.rule.type !== "has-counter")
		)
			continue;
		if (
			step.rule.type === "counter" &&
			!Object.hasOwn(subject?.counters ?? {}, step.rule.counterUid)
		)
			return {
				active: false,
				conditionUid,
				ruleSetUid: step.ruleSetUid,
				ruleIndex: step.ruleIndex,
				...(explain !== false && step.rule.hint !== undefined
					? {
							hint: step.rule.hint,
						}
					: {}),
			};
	}
	return yield* runConditionFx(plan.steps, {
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
