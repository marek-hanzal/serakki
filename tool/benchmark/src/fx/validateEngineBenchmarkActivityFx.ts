import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { EngineBenchmarkUids } from "~benchmark/constant/EngineBenchmarkUids";

type Observation = Pick<CheckpointSchema.Type["state"], "items" | "jobs">;

const requiredActivity = [
	"item moved",
	"job completed",
	"benchmark Counter hit",
	"benchmark contact",
] as const;

const observeActivityFn = (before: Observation, after: Observation) => {
	const activity = new Set<(typeof requiredActivity)[number]>();
	const earlier = new Map(
		before.items.map((item) => [
			item.id,
			item,
		]),
	);
	const later = new Map(
		after.items.map((item) => [
			item.id,
			item,
		]),
	);
	const raisedFn = (
		previous: Observation["items"][number],
		item: Observation["items"][number],
		counterUid: number,
	) => (item.counters?.[counterUid]?.value ?? 0) > (previous.counters?.[counterUid]?.value ?? 0);
	for (const item of after.items) {
		const previous = earlier.get(item.id);
		if (previous === undefined) continue;
		// Spawn and Replace issue fresh IDs. Only Move can relocate a surviving Item here.
		if (!isDeepStrictEqual(previous.location, item.location)) activity.add("item moved");
		if (raisedFn(previous, item, EngineBenchmarkUids.counters.hits))
			activity.add("benchmark Counter hit");
		if (raisedFn(previous, item, EngineBenchmarkUids.counters.contacts))
			activity.add("benchmark contact");
	}
	// A Job aborted by retirement loses its owner; a completion can leave its hits credited.
	const remaining = new Set(after.jobs.map(({ id }) => id));
	const completed = before.jobs.some(({ id, ownerItemId }) => {
		const previous = earlier.get(ownerItemId);
		const owner = later.get(ownerItemId);
		return (
			!remaining.has(id) &&
			previous !== undefined &&
			owner !== undefined &&
			raisedFn(previous, owner, EngineBenchmarkUids.counters.hits)
		);
	});
	if (completed) activity.add("job completed");
	return activity;
};

/** Compare consecutive settled Ticks before short-lived Items can move again or be renewed. */
export const validateEngineBenchmarkActivityFx = (
	start: Observation,
	steps: number,
	advanceAndReadFn: () => Observation,
) =>
	Effect.sync(() => {
		const missing = new Set(requiredActivity);
		let before = start;
		for (let step = 0; step < steps && missing.size > 0; step++) {
			const after = advanceAndReadFn();
			for (const witness of observeActivityFn(before, after)) missing.delete(witness);
			before = after;
		}
		assert.equal(
			missing.size,
			0,
			`Inactive ${[
				...missing,
			].join(", ")} in measured half`,
		);
	});
