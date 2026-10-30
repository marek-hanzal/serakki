import { Effect } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { resolveItemLifetimeEnabledFx } from "~/item-schedule/fx/resolveItemLifetimeEnabledFx";
import { selectTriggeredLineFx } from "~/line-trigger/fx/selectTriggeredLineFx";
import { enqueueLineRuntimeFx } from "~/production-job/fx/enqueueLineRuntimeFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { LineTriggerEnumSchema } from "~/production-line/schema/LineTriggerEnumSchema";
import { readLineInputAutofillCoverageFx } from "~/production-input/fx/readLineInputAutofillCoverageFx";

/** Publishes this pass's completed item batch without changing an earlier read snapshot. */
const withItemsFn = (runtime: RuntimeSchema.Type, items: RuntimeSchema.Type["items"]) => {
	if (runtime.items === items) return runtime;
	return {
		...runtime,
		items,
	};
};

/** Advances boundary identities only; a pulse admits ordinary intent before closing its final lifetime. */
export const advanceItemSchedulesFx = Effect.fn("advanceItemSchedulesFx")(function* ({
	stepStart,
	runtime,
}: {
	readonly stepStart: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	let draft = runtime;
	let items = runtime.items;
	// Pulses append intent only; they never add, replace, or relocate Items.
	// Positions therefore remain stable for this one scheduler pass.
	const indexByItemId = new Map<IdSchema.Type, number>();
	for (const [index, item] of items.entries()) indexByItemId.set(item.id, index);
	const facts: EngineFact[] = [];
	let dispatched = false;
	// One Board source cannot satisfy two owners pulsing in the same scheduler pass.
	const claimedSourceItemIds = new Set<IdSchema.Type>();
	const owners = stepStart.items
		.filter((item) => item.schedule !== undefined && item.location.scope !== "stack")
		.sort((a, b) => a.id.localeCompare(b.id));
	for (const snapshot of owners) {
		const index = indexByItemId.get(snapshot.id);
		if (index === undefined) continue;
		const item = items[index];
		if (item.location.scope === "stack") continue;
		const state = item.schedule;
		// Replacement initializes a fresh schedule even when ID and definition
		// stay the same. Relocation preserves the state that earned this step.
		if (state === undefined || state !== snapshot.schedule) continue;
		if (item.remainingUnits === 0 || state.remainingDurationMs === 0) continue;
		const lifetimeEnabled = yield* resolveItemLifetimeEnabledFx({
			item: snapshot,
			runtime: stepStart,
		});
		const intervalEnabled = item.item.interval !== undefined;
		if (!lifetimeEnabled && !intervalEnabled) continue;
		const lifetimeElapsed = lifetimeEnabled ? SimulationStepMs : 0;
		const intervalElapsed = intervalEnabled
			? Math.min(
					SimulationStepMs,
					lifetimeEnabled
						? (state.remainingDurationMs ?? SimulationStepMs)
						: SimulationStepMs,
				)
			: 0;
		const phase =
			state.remainingIntervalMs === undefined
				? undefined
				: state.remainingIntervalMs - intervalElapsed;
		const expired =
			lifetimeEnabled &&
			state.remainingDurationMs !== undefined &&
			state.remainingDurationMs <= lifetimeElapsed;
		const pulse =
			intervalEnabled &&
			phase !== undefined &&
			phase <= 0 &&
			!(expired && item.item.terminationMode === "kill-switch");
		if (pulse) {
			// Admission sees earlier aging and intent, but not this owner's final
			// lifetime decrement or any later owner's schedule change.
			draft = withItemsFn(draft, items);
			// A rejected choice consumes this pulse; never retry another line or mutate accepted work.
			const attempt = yield* Effect.gen(function* () {
				// Delivery starts after this pass. An earlier material claim must also
				// exclude the source's own pulse, which could make it busy or replace it.
				if (claimedSourceItemIds.has(item.id)) return undefined;
				const line = yield* selectTriggeredLineFx({
					item,
					runtime: draft,
					trigger: LineTriggerEnumSchema.enum["clock-interval"],
					randomSeed: `serakki:clock-interval:v1:${item.id}:${item.item.uid}:${item.schedule?.pulseSequence ?? 0}`,
				});
				if (line === undefined) return undefined;
				const coverage = yield* readLineInputAutofillCoverageFx({
					ownerItemId: item.id,
					lineUid: line.uid,
					runtime: draft,
					excludedSourceItemIds: claimedSourceItemIds,
				});
				if (coverage.type === "incomplete") return undefined;
				const queued = yield* enqueueLineRuntimeFx({
					ownerItemId: item.id,
					lineUid: line.uid,
					runtime: draft,
					trigger: LineTriggerEnumSchema.enum["clock-interval"],
				});
				return {
					queued,
					claimed: coverage.plan.entry.map((entry) => entry.sourceItemId),
				};
			}).pipe(
				Effect.catchTags({
					JobQueueFullError: () => Effect.succeed(undefined),
					LineRunUnavailableError: () => Effect.succeed(undefined),
					ItemNotOnBoardError: () => Effect.succeed(undefined),
				}),
			);
			if (attempt !== undefined) {
				draft = attempt.queued.runtime;
				facts.push(...attempt.queued.events);
				for (const sourceItemId of attempt.claimed) claimedSourceItemIds.add(sourceItemId);
			}
			dispatched = true;
		}
		// A pulse may retain its read snapshot. Copy before the first write and
		// after each read boundary; all intervening timer updates share fresh scratch.
		if (items === draft.items) items = items.slice();
		items[index] = {
			...item,
			schedule: {
				...state,
				pulseSequence: pulse ? (state.pulseSequence ?? 0) + 1 : state.pulseSequence,
				remainingIntervalMs:
					phase !== undefined && phase <= 0 && item.item.interval !== undefined
						? phase + item.item.interval.intervalMs
						: phase,
				remainingDurationMs:
					state.remainingDurationMs === undefined
						? undefined
						: Math.max(0, state.remainingDurationMs - lifetimeElapsed),
			},
		};
		dispatched ||= expired;
	}
	return {
		runtime: withItemsFn(draft, items),
		facts,
		dispatched,
	};
});
