import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { SettlementTestUids as U } from "./OutcomeSettlement.test/fixture";
import { PreviousLineUids as P, setupFx } from "./PreviousSpace.test/fixture";

it.effect(
	"starts without history and skips unavailable navigation while settling other outcomes",
	() =>
		Effect.gen(function* () {
			const { engine, owner, initial, roomFn, finishFn } = yield* setupFx();
			expect(initial.state.previousSpace).toBeUndefined();
			finishFn(U.run);
			expect(engine.readCheckpointFn().state).toMatchObject({
				currentSpace: initial.state.currentSpace,
			});
			expect(engine.readCheckpointFn().state.previousSpace).toBeUndefined();
			finishFn(P.first);
			const final = engine.readCheckpointFn();
			expect(final.state).toMatchObject({
				currentSpace: roomFn(U.room4),
				previousSpace: roomFn(U.home),
			});
			expect(final.state.items.map(({ itemUid }) => itemUid)).toEqual([
				U.owner,
				U.reward,
			]);
			expect(final.state.items.find(({ id }) => id === owner.id)).toEqual(owner);
		}),
);
it.effect(
	"toggles A → B → A and keeps the return destination through save and a fresh loaded session",
	() =>
		Effect.gen(function* () {
			const { engine, owner, roomFn, finishFn, prepared } = yield* setupFx();
			finishFn(P.toB);
			expect(engine.readCheckpointFn().state).toMatchObject({
				currentSpace: roomFn(U.room7),
				previousSpace: roomFn(U.home),
			});
			finishFn(U.run);
			const saved = engine.readCheckpointFn();
			expect(saved.state).toMatchObject({
				currentSpace: roomFn(U.home),
				previousSpace: roomFn(U.room7),
			});
			const loaded = yield* createEngineFixtureFx({
				config: prepared,
				initial: {
					kind: "restore",
					checkpoint: saved,
				},
			});
			expect(loaded.readCheckpointFn()).toEqual(saved);
			loaded.resultFn(loaded.startLineFn(owner.id, U.run));
			loaded.resultFn(loaded.advanceFn());
			expect(loaded.readCheckpointFn().state).toMatchObject({
				currentSpace: roomFn(U.room7),
				previousSpace: roomFn(U.home),
			});
		}),
);
it.effect(
	"uses committed history throughout mixed rolls and keeps only their final transition",
	() =>
		Effect.gen(function* () {
			const { engine, roomFn, finishFn } = yield* setupFx();
			finishFn(P.toB);
			finishFn(P.mixed);
			expect(engine.readCheckpointFn().state).toMatchObject({
				currentSpace: roomFn(U.home),
				previousSpace: roomFn(U.room7),
			});
			finishFn(P.home);
			finishFn(P.roundTrip);
			expect(engine.readCheckpointFn().state).toMatchObject({
				currentSpace: roomFn(U.home),
				previousSpace: roomFn(U.room7),
			});
		}),
);
it.effect(
	"resolves the return at job completion, after navigation changed since the job started",
	() =>
		Effect.gen(function* () {
			const { engine, owner, roomFn } = yield* setupFx(3, 300);
			engine.resultFn(engine.startLineFn(owner.id, U.run));
			engine.resultFn(engine.advanceFn());
			expect(engine.readCheckpointFn().state.previousSpace).toBeUndefined();
			for (const uid of [
				U.room2,
				U.room4,
			])
				engine.resultFn(
					engine.commandFn({
						op: "space.select",
						payload: {
							space: roomFn(uid),
						},
					}),
				);
			engine.resultFn(engine.advanceFn(3));
			expect(engine.readCheckpointFn().state).toMatchObject({
				jobs: [],
				currentSpace: roomFn(U.room2),
				previousSpace: roomFn(U.room4),
			});
		}),
);
it.effect(
	"preserves existing history when a later placement rolls the return back",
	() =>
		Effect.gen(function* () {
			const { engine, roomFn, finishFn } = yield* setupFx(1);
			finishFn(P.toB);
			const before = engine.readCheckpointFn();
			finishFn(P.blocked);
			const after = engine.readCheckpointFn();
			expect(after.state).toMatchObject({
				currentSpace: roomFn(U.room7),
				previousSpace: roomFn(U.home),
			});
			expect(after.state.items).toEqual(before.state.items);
			expect(after.state.jobs).toMatchObject([
				{
					remainingMs: 0,
				},
			]);
		}),
);
