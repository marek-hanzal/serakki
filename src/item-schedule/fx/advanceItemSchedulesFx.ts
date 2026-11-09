import { isItemAvailableFn } from "~/game-runtime/fn/isItemAvailableFn";
import { compareRuntimeIdentityFn } from "~/runtime-identity/fn/compareRuntimeIdentityFn";
import { Effect, Option, Random } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { advanceScheduleFn } from "~/item-schedule/fn/advanceScheduleFn";
import { readRuntimeSpaceItemsFx } from "~/game-runtime/fx/readRuntimeSpaceItemsFx";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";
import { prepareCounterChangeFx } from "~/counter/fx/prepareCounterChangeFx";
import type { IntervalSchema } from "~/item-schedule/schema/IntervalSchema";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { resolveCounterOutcomeFx } from "~/outcome/fx/resolveCounterOutcomeFx";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Advances the boundary cohort; a due stimulus is consumed before its one atomic attempt. */
export const advanceItemSchedulesFx = Effect.fnUntraced(function* ({
	stepStart,
	runtime,
	spaces,
	stepStartItems,
}: {
	readonly stepStart: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly spaces?: ReadonlySet<string>;
	/** Already selected from this exact stepStart and scope before lifecycle work. */
	readonly stepStartItems?: ReadonlyArray<RuntimeSchema.Type["items"][number]>;
}) {
	const owners = (stepStartItems ?? (yield* readRuntimeSpaceItemsFx(stepStart, spaces)))
		.filter((item) => item.schedule !== undefined)
		.sort((first, second) => compareRuntimeIdentityFn(first.id, second.id));
	const facts: EngineFact[] = [];
	if (owners.length === 0)
		return {
			runtime,
			facts,
		};
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const indexed =
		runtimeItemIndex?.readPopulationFn(runtime.items).hasDuplicateIds === false
			? runtimeItemIndex
			: undefined;
	let draft = runtime;
	let items = runtime.items;
	// Positions are hints for this fixed cohort; removed IDs never return. Value-only
	// Outcomes keep them valid, while every read verifies its ID before using the slot.
	let itemIndexes =
		indexed === undefined
			? readItemIndexesFn(items)
			: new Map(
					owners.map((item) => [
						item.id,
						indexed.findSlotFn(draft.items, item.id),
					]),
				);
	const readSlotFx = (itemId: IdSchema.Type) =>
		Effect.sync(() => {
			const hint = itemIndexes.get(itemId);
			if (hint === undefined || hint < 0) return undefined;
			if (items[hint]?.id === itemId) return hint;
			if (indexed === undefined) {
				itemIndexes = readItemIndexesFn(items);
				return itemIndexes.get(itemId);
			}
			// Clock scratch can change values only. Resolve layout changes from the last
			// pinned draft, never prepare the still-mutable scratch as a snapshot key.
			const ordinal = indexed.findSlotFn(draft.items, itemId);
			itemIndexes.set(itemId, ordinal);
			return ordinal < 0 ? undefined : ordinal;
		});
	for (const snapshot of owners) {
		const itemIndex = yield* readSlotFx(snapshot.id);
		if (itemIndex === undefined) continue;
		const item = items[itemIndex];
		if (item === undefined) continue;
		const state = item.schedule;
		// Replacement earns no time from the replaced identity's boundary.
		if (state === undefined || state !== snapshot.schedule) continue;
		const advanced = advanceScheduleFn({
			interval: item.item.interval,
			state,
		});
		if (advanced === undefined) continue;
		const { schedule, due } = advanced;
		// Clock-only writes share fresh scratch until a reader pins it; never mutate that snapshot later.
		if (items === draft.items)
			items = [
				...items,
			];
		const clockItem = {
			...item,
			schedule,
		};
		items[itemIndex] = clockItem;
		// Clock phase commits even when this exact owner cannot act; the fused Counter path is action too.
		if (!isItemAvailableFn(item)) continue;
		const singleTimer =
			due.length === 1
				? item.item.interval?.find((timer) => timer.uid === due[0].uid)
				: undefined;
		const counter = readUnconditionalCounterFn(singleTimer);
		if (
			counter !== undefined &&
			Object.hasOwn(draft.spaceUidByInstance, item.location.space) &&
			// Resolve against the pinned layout, never index mutable clock scratch.
			// A duplicate cohort slot must agree with ordinary Counter application.
			runtimeItemIndex?.findSlotFn(draft.items, item.id, item.item.uid) === itemIndex
		) {
			const prepared = yield* prepareCounterChangeFx({
				item: clockItem,
				outcome: counter,
			});
			items[itemIndex] = prepared.item;
			if (prepared.facts.length > 0)
				facts.push({
					type: "outcome:applied",
					originItemId: item.id,
					effects: [
						{
							type: "counter",
							facts: prepared.facts,
						},
					],
				});
			if (draft.items !== items) runtimeItemIndex.shareTopologyFn(draft.items, items);
			draft = withClockUpdatesFn(draft, items);
			continue;
		}
		for (const { uid, pulseSequence } of due) {
			const currentIndex = yield* readSlotFx(item.id);
			if (currentIndex === undefined) break;
			const current = items[currentIndex];
			if (current === undefined || current.schedule !== schedule) break;
			const timer = current.item.interval?.find((entry) => entry.uid === uid);
			if (timer === undefined) continue;
			const origin = current.location;
			const randomSeed = JSON.stringify([
				"timer-outcome",
				JSON.stringify([
					"item-interval",
					item.id,
					item.item.uid,
					uid,
					pulseSequence,
				]),
			]);
			if (
				timer.type === "sequence" &&
				isItemAvailableFn(current) &&
				Object.hasOwn(draft.spaceUidByInstance, origin.space) &&
				indexed?.findSlotFn(draft.items, current.id, current.item.uid) === currentIndex
			) {
				const prepared = yield* preparePrivateCounterPulseFx({
					item: current,
					runtime: draft,
					timer,
					randomSeed,
				});
				if (prepared !== undefined) {
					if (prepared.item !== current) {
						if (items === draft.items) items = items.slice();
						items[currentIndex] = prepared.item;
					}
					if (prepared.effects.length > 0)
						facts.push({
							type: "outcome:applied",
							originItemId: current.id,
							effects: prepared.effects,
						});
					continue;
				}
			}
			if (draft.items !== items) runtimeItemIndex?.shareTopologyFn(draft.items, items);
			draft = withClockUpdatesFn(draft, items);
			const attempted = yield* attemptOutcomePlanFx({
				definitions: current.item,
				subject: current,
				origin,
				outcome: timer,
				available: timer.available,
				runtime: draft,
				randomSeed,
			});
			items = attempted.runtime.items;
			draft = attempted.runtime;
			facts.push(...attempted.facts);
		}
	}
	if (draft.items !== items) runtimeItemIndex?.shareTopologyFn(draft.items, items);
	return {
		runtime: withClockUpdatesFn(draft, items),
		facts,
	};
});

/** Only exact Self and Config are read, so the caller can keep the Item array private. */
const preparePrivateCounterPulseFx = Effect.fnUntraced(function* ({
	item,
	runtime,
	timer,
	randomSeed,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly timer: Extract<
		IntervalSchema.Type,
		{
			type: "sequence";
		}
	>;
	readonly randomSeed: string;
}) {
	const leaves: CounterOutcomeSchema.Type[] = [];
	for (const leaf of timer.outcome) {
		if (leaf.type !== "counter" || leaf.available !== undefined) return undefined;
		leaves.push(leaf);
	}
	if (timer.available !== undefined) {
		const root = item.item.conditions.find(({ uid }) => uid === timer.available)?.root;
		if (root?.type !== "counter" && root?.type !== "has-counter") return undefined;
		const gate = yield* evaluateConditionGateFx({
			definitions: item.item,
			conditionUid: timer.available,
			explain: false,
			origin: item.location,
			runtime,
			contextRuntime: runtime,
			subject: item,
			subjectItemId: item.id,
		});
		if (!gate.active)
			return {
				item,
				effects: [],
			};
	}

	return yield* Effect.gen(function* () {
		// Resolve the complete plan before changing any value or allocating revisions.
		const changes: ResolvedOutcome.Counter[] = [];
		for (const outcome of leaves)
			changes.push(
				yield* resolveCounterOutcomeFx({
					outcome,
					contextRuntime: runtime,
					subject: item,
					subjectItemId: item.id,
				}),
			);
		let updated = item;
		const effects: EngineFact.AppliedOutcome.Counter[] = [];
		for (const outcome of changes) {
			const prepared = yield* prepareCounterChangeFx({
				item: updated,
				outcome,
			});
			updated = prepared.item;
			if (prepared.facts.length > 0)
				effects.push({
					type: "counter",
					facts: prepared.facts,
				});
		}
		return {
			item: updated,
			effects,
		};
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
		Random.withSeed(randomSeed),
	);
});

const readUnconditionalCounterFn = (timer: IntervalSchema.Type | undefined) => {
	if (timer?.type !== "sequence" || timer.available !== undefined || timer.outcome.length !== 1)
		return undefined;
	const outcome = timer.outcome[0];
	return outcome.type === "counter" && outcome.available === undefined ? outcome : undefined;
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
