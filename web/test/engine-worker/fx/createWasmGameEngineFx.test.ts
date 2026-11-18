import * as NodeServices from "@effect/platform-node/NodeServices";
import { loadNodeWasmGameEngineFx } from "~web/engine-worker/fx/loadNodeWasmGameEngineFx";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

it("keeps returned bytes owned when WASM memory grows and the instance closes", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createEngineFixtureFx(
					{
						config: prepareGameConfigFn(createJobTestConfig()),
					},
					loadNodeWasmGameEngineFx().pipe(Effect.provide(NodeServices.layer)),
				);
				expect(
					fixture.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const held = fixture.engine.snapshot();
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
						op: "game.acknowledgeEntry",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				expect(fixture.readCheckpointFn().state.entrySeen).toBe(true);
				fixture.engine.free();
				expect(held).toEqual(before);
			}),
		),
	);
});
