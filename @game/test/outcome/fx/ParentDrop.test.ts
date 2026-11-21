import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { SettlementTestUids as U } from "./OutcomeSettlement.test/fixture";
import { ParentLineUids as P, setupFx } from "./ParentDrop.test/fixture";

it.effect(
	"returns exact Self from its saved Inventory beside its moved owner, one nested level at a time, without navigation",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx(true),
				bagB = f.initial.state.items[1];
			if (bagB === undefined) throw new Error("Parent fixture lost its second bag.");
			f.completeFn(f.bag.id, P.visit);
			const roomA = f.roomFn(f.bag.id);
			f.completeFn(bagB.id, P.visit);
			const roomB = f.roomFn(bagB.id);
			f.completeFn(bagB.id, P.home);
			const dwarf = f.spawnFn(roomA);
			f.moveFn(f.bag.id, roomB, 1);
			for (const space of [
				roomA,
				f.initial.state.currentSpace,
			])
				f.engine.resultFn(
					f.engine.commandFn({
						op: "studio.showSpace",
						payload: {
							space,
						},
					}),
				);
			const saved = f.engine.readCheckpointFn();
			expect(saved.state.previousSpace).toBe(roomA);
			const loaded = yield* createEngineFixtureFx({
				config: f.prepared,
				initial: {
					kind: "restore",
					checkpoint: saved,
				},
			});
			expect(loaded.readCheckpointFn()).toEqual(saved);
			for (const [index, space] of [
				roomB,
				f.initial.state.currentSpace,
			].entries()) {
				loaded.resultFn(loaded.startLineFn(dwarf.id, U.run));
				loaded.resultFn(loaded.advanceFn());
				const after = loaded.readCheckpointFn();
				expect(after.state.items.find(({ id }) => id === dwarf.id)).toMatchObject({
					counters: dwarf.counters,
					location: {
						space,
						position: {
							x: 0,
							y: 0,
						},
					},
				});
				expect(after.state.currentSpace).toBe(saved.state.currentSpace);
				expect(after.state.previousSpace).toBe(saved.state.previousSpace);
				if (index === 0)
					expect(
						after.state.items.find(({ id }) => id === f.bag.id)?.location.space,
					).toBe(roomB);
				expect(after.state.items.map(({ id }) => id).toSorted((a, b) => a - b)).toEqual(
					[
						f.bag.id,
						bagB.id,
						dwarf.id,
					].toSorted((a, b) => a - b),
				);
			}
		}),
);
it.effect(
	"blocks a full parent atomically, keeps ready work, then retries using the owner's current global Board",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx();
			f.completeFn(f.bag.id, P.visit);
			const room = f.roomFn(f.bag.id);
			f.completeFn(f.bag.id, P.home);
			const dwarf = f.spawnFn(room);
			const remote = f.engine
				.readCheckpointFn()
				.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
				);
			if (remote === undefined) throw new Error("Parent fixture lost its remote Board.");
			f.moveFn(f.bag.id, remote.id, 1);
			const blocker = f.spawnFn(remote.id);
			f.spawnFn(remote.id, 2);
			f.completeFn(dwarf.id, U.run);
			const blocked = f.engine.readCheckpointFn();
			expect(blocked.state.items.find(({ id }) => id === dwarf.id)).toEqual(dwarf);
			expect(blocked.state.jobs).toMatchObject([
				{
					ownerItemId: dwarf.id,
					remainingMs: 0,
				},
			]);
			f.moveFn(blocker.id, f.initial.state.currentSpace, 1);
			f.engine.resultFn(f.engine.advanceFn());
			const final = f.engine.readCheckpointFn();
			expect(final.state.jobs).toEqual([]);
			expect(final.state.items.find(({ id }) => id === dwarf.id)).toMatchObject({
				counters: dwarf.counters,
				location: {
					space: remote.id,
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			expect(final.state.items).toHaveLength(4);
			expect(final.state.currentSpace).toBe(f.initial.state.currentSpace);
		}),
);
it.effect(
	"uses the physical Inventory origin for spawned output and rejects a global origin without committing earlier siblings",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx();
			f.completeFn(f.bag.id, P.visit);
			const room = f.roomFn(f.bag.id);
			f.completeFn(f.bag.id, P.home);
			const dwarf = f.spawnFn(room);
			f.completeFn(dwarf.id, P.spawn);
			const accepted = f.engine.readCheckpointFn();
			expect(
				accepted.state.items.find(({ itemUid }) => itemUid === U.reward)?.location,
			).toEqual({
				space: f.initial.state.currentSpace,
				position: {
					x: 1,
					y: 0,
				},
			});
			const reply = f.completeFn(f.bag.id, P.invalid);
			const rejected = f.engine.readCheckpointFn();
			expect(rejected.state.items).toEqual(accepted.state.items);
			expect(rejected.state.spaces).toEqual(accepted.state.spaces);
			expect(rejected.state.jobs).toMatchObject([
				{
					ownerItemId: f.bag.id,
					remainingMs: 0,
				},
			]);
			expect(reply.events).toEqual([]);
		}),
);
