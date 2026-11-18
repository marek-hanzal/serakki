import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import {
	createLineRuntimeAdmissionConfigFx,
	LineRuntimeAdmissionTestUids as U,
} from "./LineRuntimeAdmission.test/fixture";

it("preserves accepted work and reloadable saves while Available blocks new starts", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			const authored = yield* createLineRuntimeAdmissionConfigFx();
			const config = prepareGameConfigFn(authored);
			const engine = yield* createEngineFixtureFx({
				config,
			});
			expect(
				engine.commandFn({
					op: "game.start",
					payload: {},
				}).outcome.kind,
			).toBe("ok");
			const owner = engine.readCheckpointFn().state.items[0];
			if (owner === undefined) throw new Error("Admission fixture lost its owner.");
			expect(
				engine.commandFn({
					op: "cheat.spawnItem",
					payload: {
						itemUid: U.water,
						origin: {
							space: owner.location.space,
							position: {
								x: 2,
								y: 0,
							},
						},
					},
				}).outcome.kind,
			).toBe("ok");
			const start = {
				op: "production.start" as const,
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: owner.id,
					productionUid: U.line,
				},
			};
			expect(engine.commandFn(start).outcome.kind).toBe("ok");
			expect(
				engine.commandFn({
					op: "cheat.spawnItem",
					payload: {
						itemUid: U.modifier,
						origin: {
							space: owner.location.space,
							position: {
								x: 1,
								y: 0,
							},
						},
					},
				}).outcome.kind,
			).toBe("ok");
			const before = engine.readCheckpointFn();
			expect(engine.commandFn(start).outcome).toMatchObject({
				kind: "error",
				error: expect.arrayContaining([
					EngineErrorCode.JobOwnerBusyError,
				]),
			});
			expect(engine.readCheckpointFn()).toEqual(before);
			const restored = yield* createEngineFixtureFx({
				config,
				initial: {
					kind: "restore",
					checkpoint: before,
				},
			});
			expect(restored.readCheckpointFn()).toEqual(before);
			for (const remainingMs of [
				1000,
				1000,
				900,
			]) {
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(restored.readCheckpointFn().state.jobs[0]).toMatchObject({
					id: before.state.jobs[0]?.id,
					durationMs: 1000,
					remainingMs,
				});
			}
			const final = restored.readCheckpointFn();
			expect(
				final.state.items.some(
					({ itemUid }) => itemUid === U.water || itemUid === U.modifier,
				),
			).toBe(false);
			const resumed = yield* createEngineFixtureFx({
				config,
				initial: {
					kind: "restore",
					checkpoint: final,
				},
			});
			expect(resumed.readCheckpointFn()).toEqual(final);
		}).pipe(Effect.scoped, Effect.provide(TestNodeServicesLayer)),
	);
});
