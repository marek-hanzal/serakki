import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	testGameDirectoryConfig,
	GameDirectoryTestUids as U,
} from "~test/game-directory-support/fx/testGameDirectoryConfig";

it("captures a detached complete checkpoint and resumes the same acknowledged world", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = prepareGameConfigFn(testGameDirectoryConfig);
				const first = yield* createEngineFixtureFx({
					config,
				});
				expect(
					first.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				expect(first.readCheckpointFn().state.entrySeen).toBe(false);
				expect(
					first.commandFn({
						op: "game.acknowledgeEntry",
						payload: {},
					}).outcome,
				).toEqual({
					kind: "ok",
					result: true,
				});
				const checkpoint = first.readCheckpointFn();
				const bytes = first.binding.encodeFn(checkpoint);
				expect(
					first.commandFn({
						op: "game.acknowledgeEntry",
						payload: {},
					}).outcome,
				).toEqual({
					kind: "ok",
					result: false,
				});
				expect(first.readCheckpointFn()).toEqual(checkpoint);
				expect(
					first.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.water,
							origin: {
								space: checkpoint.state.currentSpace,
								position: {
									x: 0,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(first.readCheckpointFn().state.items).toHaveLength(
					checkpoint.state.items.length + 1,
				);
				expect(first.binding.encodeFn(checkpoint)).toEqual(bytes);
				const restored = yield* createEngineFixtureFx({
					config,
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(checkpoint);
				expect(
					restored.commandFn({
						op: "game.acknowledgeEntry",
						payload: {},
					}).outcome,
				).toEqual({
					kind: "ok",
					result: false,
				});
				expect(restored.readCheckpointFn()).toEqual(checkpoint);
				first.engine.free();
				expect(restored.readCheckpointFn()).toEqual(checkpoint);
			}),
		),
	);
});
