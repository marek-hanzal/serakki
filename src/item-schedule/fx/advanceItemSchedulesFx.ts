import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { selectItemLineFx } from "~/item-definition/fx/selectItemLineFx";
import { attemptItemTimerLineFx } from "~/item-schedule/fx/attemptItemTimerLineFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

/** Advances the boundary cohort; a due stimulus is consumed before its one atomic attempt. */
export const advanceItemSchedulesFx = Effect.fn("advanceItemSchedulesFx")(function* ({
	stepStart,
	runtime,
}: {
	readonly stepStart: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	let draft = runtime;
	const facts: EngineFact[] = [];
	let dispatched = false;
	const owners = stepStart.items
		.filter((item) => item.schedule !== undefined && item.location.scope !== "stack")
		.sort((first, second) => first.id.localeCompare(second.id));
	for (const snapshot of owners) {
		const item = draft.items.find((candidate) => candidate.id === snapshot.id);
		if (item === undefined || item.location.scope === "stack") continue;
		const state = item.schedule;
		// Replacement earns no time from the replaced identity's boundary.
		if (state === undefined || state !== snapshot.schedule) continue;
		const lifetime = item.item.lifetime;
		const interval = item.item.interval;
		const remainingDurationMs =
			state.remainingDurationMs === undefined || lifetime === undefined
				? state.remainingDurationMs
				: Math.max(0, state.remainingDurationMs - SimulationStepMs);
		const phase =
			state.remainingIntervalMs === undefined || interval === undefined
				? state.remainingIntervalMs
				: state.remainingIntervalMs - SimulationStepMs;
		if (
			remainingDurationMs === state.remainingDurationMs &&
			phase === state.remainingIntervalMs
		)
			continue;
		const pulse = interval !== undefined && phase !== undefined && phase <= 0;
		const lifetimeDue =
			lifetime !== undefined &&
			state.remainingDurationMs !== undefined &&
			state.remainingDurationMs > 0 &&
			remainingDurationMs === 0;
		const schedule = {
			...state,
			remainingDurationMs,
			remainingIntervalMs: pulse ? phase + interval.intervalMs : phase,
			pulseSequence: pulse ? (state.pulseSequence ?? 0) + 1 : state.pulseSequence,
		};
		draft = {
			...draft,
			items: draft.items.map((candidate) =>
				candidate.id === item.id
					? {
							...candidate,
							schedule,
						}
					: candidate,
			),
		};
		if (lifetimeDue)
			facts.push({
				type: GameEventEnumSchema.enum.ItemExpired,
				itemId: item.id,
				itemUid: item.item.uid,
				location: (yield* readItemPhysicalContextFx({
					item,
					runtime: draft,
				})).origin,
			});
		// Held interval clocks retain their phase, but only a Board owner emits a pulse.
		const due = [
			...(pulse && item.location.scope === "board"
				? [
						"interval" as const,
					]
				: []),
			...(lifetimeDue
				? [
						"lifetime" as const,
					]
				: []),
		];
		for (const type of due) {
			const current = draft.items.find((candidate) => candidate.id === item.id);
			if (
				current === undefined ||
				current.location.scope === "stack" ||
				current.schedule !== schedule
			)
				break;
			dispatched = true;
			const { origin } = yield* readItemPhysicalContextFx({
				item: current,
				runtime: draft,
			});
			const randomSeed = `serakki:${type}:v2:${item.id}:${item.item.uid}:${state.pulseSequence ?? 0}`;
			const line = yield* selectItemLineFx({
				item: current,
				type,
				origin,
				runtime: draft,
				randomSeed,
			});
			if (line === undefined) continue;
			const attempted = yield* attemptItemTimerLineFx({
				item: current,
				line,
				type,
				origin,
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
		dispatched,
	};
});
