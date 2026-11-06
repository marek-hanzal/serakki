import { prepareLineSelectionFx } from "~/production-line/fx/prepareLineSelectionFx";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { readSpaceExecutionOriginFn } from "~/space/fn/readSpaceExecutionOriginFn";
import { advanceScheduleFn } from "~/item-schedule/fn/advanceScheduleFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { attemptImmediateLineFx } from "~/production-line/fx/attemptImmediateLineFx";
import { assertSpaceExecutionContextFx } from "~/space/fx/assertSpaceExecutionContextFx";
import { withLineSelectionUnlocksFx } from "~/production-line/fx/withLineSelectionUnlocksFx";
import { attemptDirectOutcomeSequenceFx } from "~/outcome/fx/attemptDirectOutcomeSequenceFx";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";

/** Item timers precede this stable instance cohort; resets/new rooms first earn time next step. */
export const advanceSpaceSchedulesFx = Effect.fnUntraced(function* ({
	stepStart,
	runtime,
	spaces,
}: {
	readonly stepStart: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly spaces?: ReadonlySet<string>;
}) {
	const config = yield* GameConfigFx;
	let draft = runtime;
	const facts: EngineFact[] = [];
	for (const [space, snapshot] of Object.entries(stepStart.spaceExecutionByInstance ?? {}).sort(
		([a], [b]) => a.localeCompare(b),
	)) {
		if (spaces !== undefined && !spaces.has(space)) continue;
		const state = draft.spaceExecutionByInstance?.[space];
		if (
			state === undefined ||
			state.generation !== snapshot.generation ||
			state.schedule !== snapshot.schedule ||
			state.schedule === undefined
		)
			continue;
		const definition = config.spaces.find(({ uid }) => uid === draft.spaceUidByInstance[space]);
		if (definition === undefined)
			return yield* new SpaceNotFoundError({
				space,
			});
		yield* assertSpaceExecutionContextFx({
			definition,
			space,
		});
		const advanced = advanceScheduleFn({
			lifetime: definition.lifetime,
			interval: definition.interval,
			state: state.schedule,
		});
		if (advanced === undefined) continue;
		draft = {
			...draft,
			spaceExecutionByInstance: {
				...draft.spaceExecutionByInstance,
				[space]: {
					...state,
					schedule: advanced.schedule,
				},
			},
		};
		for (const type of [
			"interval",
			"lifetime",
		] as const) {
			if (!(type === "interval" ? advanced.pulse : advanced.lifetimeDue)) continue;
			if (draft.spaceExecutionByInstance?.[space]?.generation !== state.generation) break;
			const execution = {
				space,
				generation: state.generation,
			};
			const origin = readSpaceExecutionOriginFn({
				definition,
				space,
			});
			const randomSeed = JSON.stringify([
				"space-timer",
				type,
				space,
				state.generation,
				state.schedule.pulseSequence ?? 0,
			]);
			const sequence = match({
				type,
				definition: definition,
			})
				.with(
					{
						type: "lifetime",
						definition: {
							lifetime: P.select({
								type: "sequence",
							}),
						},
					},
					(sequence) => sequence,
				)
				.otherwise(() => undefined);
			if (sequence !== undefined) {
				const attempted = yield* attemptDirectOutcomeSequenceFx({
					definitions: definition,
					spaceExecution: execution,
					origin,
					outcome: sequence,
					runtime: draft,
					randomSeed,
				});
				draft = attempted.runtime;
				facts.push(...attempted.facts);
				continue;
			}
			const pool: LineSelectionPool = {
				owner: {
					type: "space",
					execution,
					spaceUid: definition.uid,
				},
				source: {
					type,
				},
			};
			const prepared = yield* prepareLineSelectionFx({
				pool,
				definitions: definition,
				candidates: readTimerLinesFn(definition, type) ?? [],
				readLineUidFn: ({ uid }) => uid,
				runtime: draft,
				origin,
			});
			const candidates = prepared.candidates.map((candidate) => ({
				line: candidate,
				weight: candidate.weight,
				available: candidate.available,
				executionUid: readItemLineUseUidFn({
					type,
					uid: candidate.uid,
				}),
			}));
			const attempted = yield* attemptImmediateLineFx({
				definitions: definition,
				spaceExecution: execution,
				origin,
				runtime: prepared.runtime,
				selectionPool: pool,
				candidates,
				randomSeed,
			});
			draft = attempted.runtime;
			facts.push(...attempted.facts);
		}
	}
	return {
		runtime: draft,
		facts,
	} satisfies RuntimeFactResult;
}, withLineSelectionUnlocksFx);
