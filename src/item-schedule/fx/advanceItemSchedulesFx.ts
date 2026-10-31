import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { Effect } from "effect";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { ScheduleStateSchema } from "~/item-schedule/schema/ScheduleStateSchema";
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
	let items = runtime.items;
	let itemIndexes = readItemIndexesFn(items);
	const facts: EngineFact[] = [];
	const owners = stepStart.items
		.filter((item) => item.schedule !== undefined && item.location.scope !== "stack")
		.sort((first, second) => first.id.localeCompare(second.id));
	for (const snapshot of owners) {
		const itemIndex = itemIndexes.get(snapshot.id);
		if (itemIndex === undefined) continue;
		const item = items[itemIndex];
		if (item === undefined || item.location.scope === "stack") continue;
		const state = item.schedule;
		// Replacement earns no time from the replaced identity's boundary.
		if (state === undefined || state !== snapshot.schedule) continue;
		const advanced = advanceScheduleFn(item, state);
		if (advanced === undefined) continue;
		const { schedule, pulse, lifetimeDue } = advanced;
		// Clock-only writes share fresh scratch until a reader pins it; never mutate that snapshot later.
		if (items === draft.items)
			items = [
				...items,
			];
		items[itemIndex] = {
			...item,
			schedule,
		};
		if (lifetimeDue) {
			draft = withClockUpdatesFn(draft, items);
			facts.push({
				type: GameEventEnumSchema.enum.ItemExpired,
				itemId: item.id,
				itemUid: item.item.uid,
				location: (yield* readItemPhysicalContextFx({
					item,
					runtime: draft,
				})).origin,
			});
		}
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
			const currentIndex = itemIndexes.get(item.id);
			const current = currentIndex === undefined ? undefined : items[currentIndex];
			if (
				current === undefined ||
				current.location.scope === "stack" ||
				current.schedule !== schedule
			)
				break;
			if (current.item[type]?.lines.length === 0) continue;
			draft = withClockUpdatesFn(draft, items);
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
			if (attempted.runtime.items !== items) {
				items = attempted.runtime.items;
				// Outcomes can replace, remove or append identities; positions belong to that exact array.
				itemIndexes = readItemIndexesFn(items);
			}
			draft = attempted.runtime;
			facts.push(...attempted.facts);
		}
	}
	return {
		runtime: withClockUpdatesFn(draft, items),
		facts,
	};
});

const advanceScheduleFn = (item: RuntimeItemSchema.Type, state: ScheduleStateSchema.Type) => {
	const { lifetime, interval } = item.item;
	const remainingDurationMs =
		state.remainingDurationMs === undefined || lifetime === undefined
			? state.remainingDurationMs
			: Math.max(0, state.remainingDurationMs - SimulationStepMs);
	const phase =
		state.remainingIntervalMs === undefined || interval === undefined
			? state.remainingIntervalMs
			: state.remainingIntervalMs - SimulationStepMs;
	if (remainingDurationMs === state.remainingDurationMs && phase === state.remainingIntervalMs)
		return undefined;
	const pulse = interval !== undefined && phase !== undefined && phase <= 0;
	return {
		pulse,
		lifetimeDue:
			lifetime !== undefined &&
			state.remainingDurationMs !== undefined &&
			state.remainingDurationMs > 0 &&
			remainingDurationMs === 0,
		schedule: {
			...state,
			remainingDurationMs,
			remainingIntervalMs: pulse ? phase + interval.intervalMs : phase,
			pulseSequence: pulse ? (state.pulseSequence ?? 0) + 1 : state.pulseSequence,
		},
	};
};

const readItemIndexesFn = (items: RuntimeSchema.Type["items"]) =>
	new Map(
		items.map(
			(item, index) =>
				[
					item.id,
					index,
				] as const,
		),
	);

const withClockUpdatesFn = (runtime: RuntimeSchema.Type, items: RuntimeSchema.Type["items"]) =>
	runtime.items === items
		? runtime
		: {
				...runtime,
				items,
			};
