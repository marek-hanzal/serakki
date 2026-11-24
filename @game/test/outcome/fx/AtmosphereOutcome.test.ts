// long-file: 257 lines; one Atmosphere fixture ties selection, transitions, checkpoint restore and rollback to exact Space instances.
import { expect, it } from "@effect/vitest";
import { Effect, Result } from "effect";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import {
	AtmosphereTestUids as A,
	environmentFn,
	AtmosphereLineUids as P,
	setupFx,
} from "./AtmosphereOutcome.test/fixture";

it.effect(
	"changes three independent room instances through an ordinary Item Line and retains selection after departure, source removal and save/load",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx(),
				owners = f.initial.state.items.filter(({ itemUid }) => itemUid === A.forge);
			const inventories = [];
			for (const owner of owners) {
				f.runFn(owner.id, P.visit);
				inventories.push(f.inventoryFn(owner.id));
			}
			const last = owners[1],
				firstRoom = inventories[0],
				secondRoom = inventories[1];
			if (last === undefined || firstRoom === undefined || secondRoom === undefined)
				throw new Error("Atmosphere fixture lost its independent owners.");
			f.runFn(last.id, P.home);
			f.runFn(f.toolFn(f.lab).id, A.line);
			f.runFn(f.toolFn(firstRoom).id, A.line);
			const assigned = f.engine.readCheckpointFn();
			expect(assigned.state.currentSpace).toBe(f.home);
			expect(assigned.state.atmosphereBySpace?.[f.lab]).toMatchObject({
				atmosphereUid: A.warm,
				transition: {
					durationMs: 120_000,
				},
			});
			expect(assigned.state.atmosphereBySpace?.[firstRoom]?.atmosphereUid).toBe(A.warm);
			expect(assigned.state.atmosphereBySpace?.[secondRoom]).toBeUndefined();
			f.runFn(f.toolFn(secondRoom).id, P.cold);
			const actor = f.toolFn(f.lab);
			f.runFn(actor.id, P.remove);
			for (const space of [
				f.lab,
				f.home,
			])
				f.engine.resultFn(
					f.engine.commandFn({
						op: "space.select",
						payload: {
							space,
						},
					}),
				);
			const saved = f.engine.readCheckpointFn();
			expect(saved.state.items.some(({ id }) => id === actor.id)).toBe(false);
			const loaded = yield* createEngineFixtureFx({
				config: f.prepared,
				initial: {
					kind: "restore",
					checkpoint: saved,
				},
			});
			expect(loaded.readCheckpointFn()).toEqual(saved);
			for (const space of [
				f.lab,
				...inventories,
			])
				expect(environmentFn(loaded, space).atmosphereUid).toBe(
					space === secondRoom ? A.cold : A.warm,
				);
			expect(saved.state.spaces).toEqual(assigned.state.spaces);
		}),
);
it.effect(
	"orders choices, replaces the running front from its prior target, preserves noops and rolls back failed tails",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx(),
				actor = f.toolFn(f.lab);
			f.runFn(actor.id, P.ordered);
			const selected = f.engine.readCheckpointFn();
			expect(selected.state.atmosphereBySpace?.[f.home]).toBeUndefined();
			expect(selected.state.atmosphereBySpace?.[f.lab]).toEqual({
				atmosphereUid: A.cold,
				transition: {
					fromAtmosphereUid: A.warm,
					durationMs: 120_000,
					elapsedMs: 2_250,
				},
			});
			f.engine.resultFn(f.engine.advanceFn(9));
			const midway = f.engine.readCheckpointFn();
			f.runFn(actor.id, P.same);
			const same = f.engine.readCheckpointFn();
			expect(same.state.atmosphereBySpace?.[f.lab]).toEqual({
				atmosphereUid: A.cold,
				transition: {
					fromAtmosphereUid: A.warm,
					durationMs: 120_000,
					elapsedMs: 24_750,
				},
			});
			f.runFn(actor.id, P.retarget);
			const retargeted = f.engine.readCheckpointFn();
			expect(retargeted.state.atmosphereBySpace?.[f.lab]).toEqual({
				atmosphereUid: A.warm,
				transition: {
					fromAtmosphereUid: A.cold,
					durationMs: 27_000,
					elapsedMs: 2_250,
				},
			});
			f.engine.resultFn(f.engine.advanceFn(9));
			const persisted = f.engine.readCheckpointFn();
			expect(persisted.state.atmosphereBySpace?.[f.lab]?.transition).toEqual({
				fromAtmosphereUid: A.cold,
				durationMs: 27_000,
				elapsedMs: 22_500,
			});
			const loaded = yield* createEngineFixtureFx({
				config: f.prepared,
				initial: {
					kind: "restore",
					checkpoint: persisted,
				},
			});
			expect(loaded.readCheckpointFn()).toEqual(persisted);
			loaded.resultFn(loaded.advanceFn());
			expect(
				loaded.readCheckpointFn().state.atmosphereBySpace?.[f.lab]?.transition,
			).toMatchObject({
				elapsedMs: 24_750,
				durationMs: 27_000,
			});
			loaded.resultFn(loaded.advanceFn());
			expect(loaded.readCheckpointFn().state.atmosphereBySpace?.[f.lab]).toEqual({
				atmosphereUid: A.warm,
			});
			const corrupt = structuredClone(persisted),
				front = corrupt.state.atmosphereBySpace?.[f.lab]?.transition;
			if (front === undefined) throw new Error("Atmosphere fixture lost its saved front.");
			front.fromAtmosphereUid = 999001;
			expect(
				Result.isFailure(
					yield* readEngineAdmissionFx({
						config: f.prepared,
						checkpoint: corrupt,
					}),
				),
			).toBe(true);
			const before = f.engine.readCheckpointFn();
			const blocked = f.runFn(actor.id, P.blocked);
			expect(blocked.events).toEqual([]);
			const rolled = f.engine.readCheckpointFn();
			expect(rolled.state.items).toEqual(before.state.items);
			expect(rolled.state.atmosphereBySpace?.[f.lab]).toEqual({
				atmosphereUid: A.warm,
				transition: {
					fromAtmosphereUid: A.cold,
					durationMs: 27_000,
					elapsedMs: 24_750,
				},
			});
			const job = rolled.state.jobs[0];
			if (job === undefined) throw new Error("Blocked Atmosphere lost its paid Job.");
			f.engine.resultFn(
				f.engine.commandFn({
					op: "production.cancelJob",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: actor.id,
						jobId: job.id,
					},
				}),
			);
			f.engine.resultFn(f.engine.startLineFn(actor.id, P.spawn));
			const exhaustedBefore = {
				...f.engine.readCheckpointFn(),
				identityCursor: Number.MAX_SAFE_INTEGER,
			};
			const exhausted = yield* createEngineFixtureFx({
				config: f.prepared,
				initial: {
					kind: "restore",
					checkpoint: exhaustedBefore,
				},
			});
			/* The first step finishes the front. The second fails when the spawn issues an identity. */
			expect(exhausted.advanceFn(2).outcome).toMatchObject({
				kind: "error",
				error: {
					code: EngineErrorCode.InvalidRuntime,
				},
			});
			expect(exhausted.readCheckpointFn()).toEqual(exhaustedBefore);
			exhausted.resultFn(exhausted.advanceFn());
			expect(exhausted.readCheckpointFn().state.atmosphereBySpace?.[f.lab]).toEqual({
				atmosphereUid: A.warm,
			});
			expect(midway.state.atmosphereBySpace?.[f.lab]?.transition?.elapsedMs).toBe(22_500);
		}),
);
it.effect(
	"keeps Item reset order and removes exact Inventory atmosphere state on destruction",
	() =>
		Effect.gen(function* () {
			const f = yield* setupFx();
			f.runFn(f.toolFn(f.lab).id, P.reset);
			expect(
				f.engine.readCheckpointFn().state.atmosphereBySpace?.[f.lab]?.atmosphereUid,
			).toBe(A.warm);
			f.runFn(f.toolFn(f.lab).id, P.resetAgain);
			expect(
				f.engine.readCheckpointFn().state.atmosphereBySpace?.[f.lab]?.atmosphereUid,
			).toBe(A.warm);
			const owner = f.initial.state.items.find(({ itemUid }) => itemUid === A.forge);
			if (owner === undefined)
				throw new Error("Atmosphere fixture lost its Inventory owner.");
			f.runFn(owner.id, P.visit);
			const room = f.inventoryFn(owner.id);
			f.runFn(owner.id, P.home);
			f.runFn(f.toolFn(room).id, P.cold);
			f.runFn(owner.id, P.removeOwner);
			const destroyed = f.engine.readCheckpointFn();
			expect(destroyed.state.atmosphereBySpace?.[room]).toBeUndefined();
			expect(destroyed.state.spaces.some(({ id }) => id === room)).toBe(false);
			f.engine.resultFn(
				f.engine.commandFn({
					op: "space.reset",
					payload: {
						space: f.lab,
						spaceUid: A.home,
					},
				}),
			);
			const reset = f.engine.readCheckpointFn();
			expect(reset.state.atmosphereBySpace?.[f.lab]).toBeUndefined();
			expect(reset.state.spaces.find(({ id }) => id === f.lab)?.activeDef).toBe(A.home);
			const successor = reset.state.items.find(
				({ itemUid, location }) => itemUid === A.forge && location.space === f.lab,
			);
			if (successor === undefined) throw new Error("Global reset lost its successor owner.");
			expect(successor.id).not.toBe(owner.id);
			f.runFn(successor.id, P.visit);
			const recreated = f.inventoryFn(successor.id);
			expect(recreated).not.toBe(room);
			expect(
				f.engine.readCheckpointFn().state.atmosphereBySpace?.[recreated],
			).toBeUndefined();
		}),
);
