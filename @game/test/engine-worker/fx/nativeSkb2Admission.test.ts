import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createMalformedInputsFn } from "./nativeSkb2Admission.test/fixture";

const engineFx = () =>
	createEngineFixtureFx({
		config: prepareGameConfigFn(createJobTestConfig()),
	});

it("refuses malformed SKB2 input and non-command op codes before dispatch without changing the world", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { binding, engine, commandFn } = yield* engineFx();
				const before = engine.snapshot();
				// The reader throws its refusal; an admitted message that is no command gets an error reply.
				const refusalFn = (input: Uint8Array) => {
					try {
						return binding.decodeFn(engine.command(input));
					} catch (error) {
						const { nativeError } = z
							.object({
								nativeError: z.instanceof(Uint8Array),
							})
							.parse(error);
						return binding.decodeFn(nativeError);
					}
				};
				const malformed = createMalformedInputsFn(binding.encodeFn);
				expect(
					malformed.map(([name, input]) => [
						name,
						refusalFn(input),
					]),
				).toEqual(
					malformed.map(([name]) => [
						name,
						{
							code: EngineErrorCode.InvalidMessage,
						},
					]),
				);

				const ops = [
					[
						258,
						EngineErrorCode.InvalidMessage,
					],
					[
						2.5,
						EngineErrorCode.InvalidMessage,
					],
					[
						"game.acknowledgeEntry",
						EngineErrorCode.InvalidMessage,
					],
					[
						Skb2.Query["publication.context"],
						EngineErrorCode.UnsupportedOperation,
					],
					[
						255,
						EngineErrorCode.UnsupportedOperation,
					],
				] as const;
				expect(
					ops.map(([op]) =>
						refusalFn(
							binding.encodeFn({
								op,
								payload: {},
							}),
						),
					),
				).toEqual(
					ops.map(([, code]) => ({
						sequence: 0,
						identityCursor: 0,
						events: [],
						outcome: {
							kind: "error",
							error: {
								code,
							},
						},
					})),
				);
				expect(engine.snapshot()).toEqual(before);
				expect(
					commandFn({
						op: "game.acknowledgeEntry",
						payload: {},
					}),
				).toMatchObject({
					sequence: 1,
					outcome: {
						kind: "ok",
						result: true,
					},
				});
			}),
		),
	);
});

it("reads 8000 nested SKB2 arrays without exhausting the native stack", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { binding, engine } = yield* engineFx();
				let nested: unknown = null;
				for (let depth = 0; depth < 8000; depth++)
					nested = [
						nested,
					];
				// Checkpoint admission, not the reader, refuses the shape: all 8000 frames were read.
				expect(() =>
					engine.query(
						binding.encodeFn({
							op: Skb2.Query["checkpoint.validate"],
							payload: {
								checkpoint: nested,
							},
						}),
					),
				).toThrow(
					expect.objectContaining({
						code: EngineErrorCode.InvalidRuntime,
					}),
				);
			}),
		),
	);
});
