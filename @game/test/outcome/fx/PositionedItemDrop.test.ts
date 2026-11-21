import type { z } from "zod";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { eventsFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	PositionedUids as U,
	configFn,
	dropFn,
	untargetedDropFn,
} from "./PositionedItemDrop.test/fixture";

/** Optionally places a working target on the remote Board, then completes the actor's Line once. */
const runFx = Effect.fn(function* (outcomes: z.infer<typeof OutcomeSchema>[], targetX: number | undefined) {
	const engine = yield* createStartedEngineFixtureFx({
		config: prepareGameConfigFn(configFn(outcomes, targetX !== undefined)),
	});
	const spaces = engine.readCheckpointFn().state.spaces;
	const home = spaces.find(({ creatingDef, ownerId }) => ownerId === 0 && creatingDef === U.home);
	const remote = spaces.find(
		({ creatingDef, ownerId }) => ownerId === 0 && creatingDef === U.remote,
	);
	if (home === undefined) throw new Error("Positioned fixture lost its home.");
	if (targetX !== undefined) {
		if (remote === undefined) throw new Error("Positioned fixture lost its target Board.");
		const target = engine.spawnFn(U.target, targetX, 0, remote.id);
		engine.resultFn(engine.startLineFn(target.id, U.work));
	}
	const actor = engine.spawnFn(U.actor, 0, 0, home.id);
	const before = engine.readCheckpointFn();
	const target = before.state.items.find(({ itemUid }) => itemUid === U.target);
	engine.resultFn(engine.startLineFn(actor.id, U.line));
	const reply = engine.advanceFn();
	engine.resultFn(reply);
	return {
		before,
		actor,
		target,
		remote: remote?.id,
		after: engine.readCheckpointFn(),
		events: eventsFn(reply.events),
	};
});

it.effect(
	"places the complete cohort around a working occupied coordinate without invoking matching Apply or Receive",
	() =>
		Effect.gen(function* () {
			const result = yield* runFx(
				[
					dropFn(2),
					{
						...dropFn(),
						itemUid: U.output,
					},
				],
				1,
			);
			expect(result.after.state.currentSpace).toBe(result.actor.location.space);
			expect(result.after.state.items.find(({ id }) => id === result.target?.id)).toEqual(
				result.target,
			);
			expect(result.after.state.items.find(({ id }) => id === result.actor.id)).toEqual(
				result.actor,
			);
			// The target's running Job survives positioned output landing around it.
			expect(result.after.state.jobs).toMatchObject([
				{
					ownerItemId: result.target?.id,
					productionUid: U.work,
					remainingMs: 900,
				},
			]);
			expect(result.after.state.items.map(({ itemUid }) => itemUid)).toEqual([
				U.target,
				U.actor,
				U.spawned,
				U.spawned,
				U.output,
			]);
			const placed = result.after.state.items.filter(
				({ location, id }) => location.space === result.remote && id !== result.target?.id,
			);
			expect(placed.map(({ location }) => location.position.x)).toEqual([
				0,
				2,
				3,
			]);
			expect(
				result.events
					.filter(
						({ type }) => type.startsWith("item:") || type.startsWith("job:aborted"),
					)
					.map(({ type }) => type),
			).toEqual([
				"item:spawned",
				"item:spawned",
				"item:spawned",
			]);
		}),
);
it.effect(
	"uses the free addressed coordinate without searching for nearby interaction targets",
	() =>
		Effect.gen(function* () {
			const result = yield* runFx(
				[
					dropFn(),
				],
				2,
			);
			expect(result.after.state.items.find(({ id }) => id === result.target?.id)).toEqual(
				result.target,
			);
			expect(
				result.after.state.items.find(({ itemUid }) => itemUid === U.spawned)?.location,
			).toEqual({
				space: result.remote,
				position: {
					x: 1,
					y: 0,
				},
			});
			expect(
				result.events
					.filter(({ type }) => type.startsWith("item:"))
					.map(({ type }) => type),
			).toEqual([
				"item:spawned",
			]);
		}),
);
it.effect(
	"rolls back earlier Outcomes and fresh destination initialization when the complete quantity cannot fit",
	() =>
		Effect.gen(function* () {
			const result = yield* runFx(
				[
					untargetedDropFn(U.output, U.home),
					dropFn(5),
				],
				undefined,
			);
			expect(
				result.before.state.spaces.some(({ creatingDef }) => creatingDef === U.remote),
			).toBe(false);
			expect(result.after.state.spaces).toEqual(result.before.state.spaces);
			expect(result.after.state.items).toEqual(result.before.state.items);
			expect(result.after.state.jobs).toMatchObject([
				{
					ownerItemId: result.actor.id,
					remainingMs: 0,
				},
			]);
			expect(result.events).toEqual([]);
		}),
);
