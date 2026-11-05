import { prepareLineSelectionFx } from "~/production-line/fx/prepareLineSelectionFx";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";
import { LineNotFoundError } from "~/production-line/error/LineNotFoundError";
import { Effect } from "effect";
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
			const pool: LineSelectionPool = {
				owner: {
					type: "space",
					execution: {
						space,
						generation: state.generation,
					},
					spaceUid: definition.uid,
				},
				source: {
					type,
				},
			};
			const origin = readSpaceExecutionOriginFn({
				definition,
				space,
			});
			const prepared = yield* prepareLineSelectionFx({
				pool,
				definitions: definition,
				candidates: definition[type]?.lines ?? [],
				readLineUidFn: ({ lineUid }) => lineUid,
				runtime: draft,
				origin,
			});
			const candidates: attemptImmediateLineFx.Candidate[] = [];
			for (const { lineUid, weight, available } of prepared.candidates) {
				const line = definition.lines.find(({ uid }) => uid === lineUid);
				if (line === undefined)
					return yield* new LineNotFoundError({
						spaceUid: definition.uid,
						lineUid,
					});
				candidates.push({
					line,
					weight,
					available,
					executionUid: readItemLineUseUidFn({
						type,
						uid: lineUid,
					}),
				});
			}
			const attempted = yield* attemptImmediateLineFx({
				definitions: definition,
				spaceExecution: {
					space,
					generation: state.generation,
				},
				origin,
				runtime: prepared.runtime,
				selectionPool: pool,
				candidates,
				randomSeed: JSON.stringify([
					"space-timer",
					type,
					space,
					state.generation,
					state.schedule.pulseSequence ?? 0,
				]),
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
