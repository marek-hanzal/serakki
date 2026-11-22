import { expect, it } from "@effect/vitest";
import {
	item,
	reset,
	setupFx,
	spaceIdFn,
	SpaceResetUids as U,
} from "./SpaceResetOutcome.test/fixture";
import { Effect } from "effect";
import { eventsFn } from "./OutcomeSettlement.test/fixture";

it.effect(
	"resets only the outcome origin space, preserving authored item/reset order and final spawn facts",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx([
					item,
					reset,
					item,
				]),
				after = f.runFn(901);
			expect(after.state.currentSpace).toBe(f.before.state.currentSpace);
			const untouched = f.before.state.items.find(
				({ location }) => location.space === f.before.state.currentSpace,
			);
			expect(after.state.items.find(({ id }) => id === untouched?.id)).toEqual(untouched);
			expect(
				Object.fromEntries(
					after.state.spaces.map(({ id, activeDef }) => [
						id,
						activeDef,
					]),
				),
			).toEqual({
				[f.before.state.currentSpace]: U.start,
				[f.remote]: U.next,
			});
			expect(
				after.state.items
					.filter(({ location }) => location.space === f.remote)
					.map(({ itemUid }) => itemUid),
			).toEqual([
				U.lens,
				U.log,
			]);
			expect(after.events.filter(({ type }) => type === "space:reset")).toEqual([
				{
					type: "space:reset",
					space: f.remote,
					spaceUid: U.next,
				},
			]);
			const spawns = after.events.filter(({ type }) => type === "item:spawned");
			expect(spawns).toHaveLength(1);
			expect(after.state.items.some(({ id }) => id === spawns[0]?.itemId)).toBe(true);
		}),
);
it.effect(
	"refuses an uninitialized named target and resets initialized targets without moving the player or retargeting later outcomes",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx([
				{
					...reset,
					targetSpaceUid: U.room2,
				},
			]);
			expect(f.before.state.spaces.some(({ creatingDef }) => creatingDef === U.room2)).toBe(
				false,
			);
			const refused = f.runFn(901);
			expect(refused.state.items).toEqual(f.before.state.items);
			expect(refused.state.spaces).toEqual(f.before.state.spaces);
			expect(refused.events).toEqual([]);
			const job = refused.state.jobs[0];
			if (job === undefined) throw new Error("Named reset refusal lost its ready Job.");
			f.engine.resultFn(
				f.engine.commandFn({
					op: "production.cancelJob",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: f.actor.id,
						jobId: job.id,
					},
				}),
			);
			f.runFn(902);
			const after = f.runFn(903);
			const home = spaceIdFn(after.state, U.start),
				named = spaceIdFn(after.state, U.room2);
			expect(after.state.currentSpace).toBe(home);
			expect(
				Object.fromEntries(
					after.state.spaces.map(({ id, activeDef }) => [
						id,
						activeDef,
					]),
				),
			).toEqual({
				[home]: U.next,
				[f.remote]: U.remote,
				[named]: U.next,
			});
			expect(
				after.state.items.map(({ location, itemUid }) => [
					location.space,
					itemUid,
				]),
			).toEqual(
				expect.arrayContaining([
					[
						home,
						U.lens,
					],
					[
						f.remote,
						U.log,
					],
					[
						named,
						U.lens,
					],
				]),
			);
			expect(after.events.filter(({ type }) => type === "space:reset")).toEqual([
				{
					type: "space:reset",
					space: home,
					spaceUid: U.next,
				},
				{
					type: "space:reset",
					space: named,
					spaceUid: U.next,
				},
			]);
		}),
);
it.effect(
	"a missing global destination rolls back earlier placements without publishing navigation",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx([
				item,
				{
					type: "space",
					space: {
						type: "space",
						spaceUid: 999001,
					},
				},
			]);
			const after = f.runFn(901);
			expect(after.state.items).toEqual(f.before.state.items);
			expect(after.state.spaces).toEqual(f.before.state.spaces);
			expect(after.state.currentSpace).toBe(f.before.state.currentSpace);
			expect(after.state.jobs).toMatchObject([
				{
					ownerItemId: f.actor.id,
					remainingMs: 0,
				},
			]);
			expect(after.events).toEqual([]);
		}),
);

it.effect.each([
	{
		name: "skips a ready Job whose owner is retired earlier in the Tick",
		rejectReset: false,
	},
	{
		name: "completes the restored Job in the same Tick after a reset rolls back",
		rejectReset: true,
	},
])("$name", ({ rejectReset }) =>
	Effect.gen(function* () {
		const resetHome = {
			...reset,
			targetSpaceUid: U.start,
		};
		const f = yield* setupFx(
			rejectReset
				? [
						resetHome,
						{
							...reset,
							targetSpaceUid: U.room2,
						},
					]
				: [
						resetHome,
					],
		);
		const owner = f.before.state.items.find(
			({ location }) => location.space === f.before.state.currentSpace,
		);
		if (owner === undefined) throw new Error("Space reset fixture lost its home owner.");
		f.engine.resultFn(f.engine.startLineFn(f.actor.id, 901));
		f.engine.resultFn(f.engine.startLineFn(owner.id, 902));
		const paid = f.engine.readCheckpointFn();
		const [resetJob, laterJob] = paid.state.jobs;
		if (resetJob === undefined || laterJob === undefined)
			throw new Error("Space reset fixture needs two ready Jobs.");
		expect(resetJob.id).toBeLessThan(laterJob.id);

		const reply = f.engine.advanceFn();
		f.engine.resultFn(reply);
		const events = eventsFn(reply.events);
		const after = f.engine.readCheckpointFn();
		const completed = rejectReset ? laterJob : resetJob;
		expect(events.filter(({ type }) => type === "job:completed")).toMatchObject([
			{
				jobId: completed.id,
				ownerItemId: completed.ownerItemId,
				space: rejectReset ? owner.location.space : f.remote,
			},
		]);

		if (rejectReset) {
			expect(after.state.items).toEqual(paid.state.items);
			expect(after.state.jobs).toEqual([
				resetJob,
			]);
			expect(events.filter(({ type }) => type === "space:reset")).toEqual([]);
			/* The draft reset issues a Lens identity and revision before the later reset refuses. */
			expect(spaceIdFn(after.state, U.room2)).toBe(paid.identityCursor + 3);
		} else {
			expect(after.state.items.some(({ id }) => id === owner.id)).toBe(false);
			expect(after.state.jobs).toEqual([]);
			expect(events.filter(({ type }) => type === "space:reset")).toEqual([
				{
					type: "space:reset",
					space: owner.location.space,
					spaceUid: U.next,
				},
			]);
		}
	}),
);
