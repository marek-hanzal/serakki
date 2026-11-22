import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

it("keeps returned bytes owned when WASM memory grows and the instance closes", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createEngineFixtureFx(prepareGameConfigFn(startTestConfig));
				expect(
					fixture.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const held = fixture.engine.inspectWorld();
				const before = held.slice();

				// Reserving a request larger than the image's initial 32 MiB grows linear memory.
				const malformed = new Uint8Array(33 * 1024 * 1024);
				expect(() => fixture.engine.command(malformed)).toThrow(
					expect.objectContaining({
						code: EngineErrorCode.InvalidMessage,
					}),
				);
				expect(
					fixture.commandFn({
						op: "cheat.setSpeedUp",
						payload: {
							enabled: true,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(fixture.readCheckpointFn().state.cheats.speedUpGameplay).toBe(true);
				fixture.engine.free();
				expect(held).toEqual(before);
			}),
		),
	);
});
