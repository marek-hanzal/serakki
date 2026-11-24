import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import {
	createStartedEngineFixtureFx,
	restoreEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";

it.effect(
	"keeps the watched Detail on the terminal Item, including changes made inside the removal transaction",
	() =>
		Effect.gen(function* () {
			const config = createSessionConfigFn(5000);
			config.counters = [
				{
					uid: 70,
					title: "Hits",
				},
			];
			const item = config.items[1]!;
			item.counters = [
				{
					uid: 70,
					initial: 2,
					min: 0,
					max: 10,
				},
			];
			item.interval = [
				{
					uid: 71,
					intervalMs: 5000,
					type: "sequence",
					outcome: [],
				},
			];
			item.production!.lines[0]!.outcome = {
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: 70,
						delta: 5,
					},
					{
						type: "remove",
					},
				],
			};
			const fixture = yield* createDropFixtureFx(config);
			const before = fixture.readCheckpointFn(),
				initial = before.state.items[0]!;
			fixture.controlFn("view.set", {
				viewRevision: 1,
				boardObservationRevision: null,
				detail: {
					watchId: 1,
					target: {
						kind: "instance",
						itemId: initial.id,
					},
				},
			});
			fixture.resultFn(fixture.startLineFn(initial.id, 30));
			const reply = fixture.advanceFn(50);
			expect(reply.outcome.kind).toBe("ok");
			expect(fixture.readCheckpointFn().state.items).toEqual([]);
			const terminal = fixture.viewFn().detail;
			expect(terminal).toMatchObject({
				target: {
					kind: "removed",
					itemId: initial.id,
					itemUid: 1,
					removedAtSequence: reply.sequence,
				},
				counters: [
					{
						uid: 70,
						min: 0,
						max: 10,
						value: 7,
					},
				],
			});
			expect(initial.schedule?.[71]?.remainingMs).toBe(5000);
			fixture.spawnFn(2, 1);
			expect(fixture.viewFn().detail).toEqual(terminal);
			expect(before.state.items[0]?.counters?.[70]?.value).toBe(2);
		}),
);
it.effect(
	"leaves the World untouched when a missing or failing reset transaction is refused",
	() =>
		Effect.gen(function* () {
			const config = createSessionConfigFn();
			config.spaces.push({
				...config.spaces[0]!,
				uid: 11,
				title: "Replacement",
				board: [
					{
						itemUid: 2,
						x: 0,
						y: 0,
					},
					{
						itemUid: 1,
						x: 1,
						y: 0,
					},
				],
			});
			const prepared = prepareGameConfigFn(config);
			const started = yield* createStartedEngineFixtureFx({
				config: prepared,
			});
			const fixture = yield* restoreEngineFixtureFx(prepared, {
				...started.readCheckpointFn(),
				identityCursor: Number.MAX_SAFE_INTEGER - 2,
			});
			const before = fixture.readCheckpointFn();
			const missing = fixture.commandFn({
				op: "space.reset",
				payload: {
					space: before.state.currentSpace,
					spaceUid: 999,
				},
			});
			expect(missing.outcome.kind).toBe("error");
			expect(fixture.readCheckpointFn().state).toEqual(before.state);
			const reply = fixture.commandFn({
				op: "space.reset",
				payload: {
					space: before.state.currentSpace,
					spaceUid: 11,
				},
			});
			expect(reply.outcome).toEqual({
				kind: "error",
				error: {
					code: EngineErrorCode.InvalidRuntime,
				},
			});
			const after = fixture.readCheckpointFn();
			expect(after.state).toEqual(before.state);
			expect(after.sequence).toBe(before.sequence);
			expect(after.random).toEqual(before.random);
			expect(after.identityCursor).toBe(Number.MAX_SAFE_INTEGER);
		}),
);
