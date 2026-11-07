import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { readSpaceExecutionOriginFn } from "~/space/fn/readSpaceExecutionOriginFn";
import { advanceScheduleFn } from "~/item-schedule/fn/advanceScheduleFn";
import { assertSpaceExecutionContextFx } from "~/space/fx/assertSpaceExecutionContextFx";
import { attemptDirectOutcomePlanFx } from "~/outcome/fx/attemptDirectOutcomePlanFx";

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
		for (const { uid, pulseSequence } of advanced.due) {
			const timer = definition.interval?.find((entry) => entry.uid === uid);
			if (timer === undefined) continue;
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
				uid,
				space,
				state.generation,
				pulseSequence,
			]);
			const attempted = yield* attemptDirectOutcomePlanFx({
				definitions: definition,
				spaceExecution: execution,
				origin,
				outcome: timer,
				runtime: draft,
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
});
