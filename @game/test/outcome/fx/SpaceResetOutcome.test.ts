import { expect, it } from "@effect/vitest";
import {
	item,
	reset,
	setupFx,
	spaceIdFn,
	SpaceResetUids as U,
} from "./SpaceResetOutcome.test/fixture";
import { Effect } from "effect";

it.effect(
	"resets only the outcome origin space, preserving authored item/reset order and the final spawn",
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
		}),
);
it.effect(
	"rolls back earlier placements without navigation when a named reset reaches an unopened Space",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx([
				item,
				{
					...reset,
					targetSpaceUid: U.room2,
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

		f.engine.resultFn(f.engine.advanceFn());
		const after = f.engine.readCheckpointFn();

		if (rejectReset) {
			expect(after.state.items).toEqual(paid.state.items);
			expect(after.state.jobs).toEqual([
				resetJob,
			]);
			/* The draft reset issues a Lens identity and revision before the later reset refuses. */
			expect(spaceIdFn(after.state, U.room2)).toBe(paid.identityCursor + 3);
		} else {
			expect(after.state.items.some(({ id }) => id === owner.id)).toBe(false);
			expect(after.state.jobs).toEqual([]);
		}
	}),
);
