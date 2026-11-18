import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

const addon = fileURLToPath(
	new URL("../../../.out/engine/native/serakki-engine.node", import.meta.url),
);

it("admits sliced input and keeps returned bytes owned through rejection, later calls and free", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const binding = yield* loadNativeGameEngineFx(addon);
				const input = binding.encodeFn({
					config: readCoreGameConfigFn(prepareGameConfigFn(createJobTestConfig())),
					preferences: {
						cheats: false,
						simpleMode: false,
					},
					initial: {
						kind: "new",
						random: [
							1,
							2,
							3,
							4,
						],
					},
				});
				const padded = new Uint8Array(input.length + 7);
				padded.set(input, 7);
				const engine = yield* Effect.acquireRelease(
					Effect.sync(() => binding.createFn(padded.subarray(7))),
					(value) => Effect.sync(() => value.free()),
				);
				const concurrent = yield* Effect.acquireRelease(
					Effect.sync(() => binding.createFn(input)),
					(value) => Effect.sync(() => value.free()),
				);
				const concurrentBefore = concurrent.snapshot().slice();
				padded.fill(0);
				const start = engine.command(
					binding.encodeFn({
						op: Skb2.Command["game.start"],
						payload: {},
					}),
				);
				expect(NativeCommandReplySchema.parse(binding.decodeFn(start)).outcome.kind).toBe(
					"ok",
				);
				const held = engine.snapshot();
				const before = held.slice();

				const detached = new Uint8Array(8);
				structuredClone(detached.buffer, {
					transfer: [
						detached.buffer,
					],
				});
				expect(() => engine.command(detached)).toThrow(
					expect.objectContaining({
						code: EngineErrorCode.InvalidNativeArguments,
					}),
				);
				assert.throws(
					() => engine.command(Uint8Array.of(0)),
					(error: unknown) => {
						assert.ok(error instanceof Error);
						assert.equal(
							Object.getOwnPropertyDescriptor(error, "code")?.value,
							EngineErrorCode.InvalidMessage,
						);
						const bytes: unknown = Object.getOwnPropertyDescriptor(
							error,
							"nativeError",
						)?.value;
						assert.ok(bytes instanceof Uint8Array);
						assert.deepEqual(binding.decodeFn(bytes), {
							code: EngineErrorCode.InvalidMessage,
						});
						return true;
					},
				);
				expect(engine.snapshot()).toEqual(before);

				const reply = engine.command(
					binding.encodeFn({
						op: Skb2.Command["game.acknowledgeEntry"],
						payload: {},
					}),
				);
				expect(NativeCommandReplySchema.parse(binding.decodeFn(reply)).outcome.kind).toBe(
					"ok",
				);
				const updated = engine.snapshot();
				expect(binding.decodeFn(updated)).toMatchObject({
					state: {
						entrySeen: true,
					},
				});
				const updatedCopy = updated.slice();
				updated.fill(0);
				expect(engine.snapshot()).toEqual(updatedCopy);
				engine.free();
				engine.free();
				expect(() => engine.snapshot()).toThrow(
					expect.objectContaining({
						code: EngineErrorCode.NativeEngineFailure,
					}),
				);
				expect(held).toEqual(before);
				expect(concurrent.snapshot()).toEqual(concurrentBefore);
			}),
		),
	);
});
