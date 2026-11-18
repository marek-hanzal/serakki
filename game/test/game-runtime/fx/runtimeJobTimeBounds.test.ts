import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { fixtureFn } from "./forceRemoveRuntimeItemFx.test/fixture";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { encodeEngineMessageFn } from "~/engine-worker/fn/encodeEngineMessageFn";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";

it.each([
	{
		durationMs: Infinity,
		remainingMs: Infinity,
		wireReject: true,
	},
	{
		durationMs: Number.MAX_SAFE_INTEGER + 1,
		remainingMs: Number.MAX_SAFE_INTEGER + 1,
		wireReject: false,
	},
	{
		durationMs: 1000,
		remainingMs: NaN,
		wireReject: true,
	},
])(
	"refuses invalid restored Job times before admission ($durationMs/$remainingMs)",
	async ({ durationMs, remainingMs, wireReject }) => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { config, state } = fixtureFn();
					const prepared = prepareGameConfigFn(config);
					const valid = {
						sequence: 0,
						identityCursor: 2000,
						random: [
							1,
							2,
							3,
							4,
						] satisfies [
							number,
							number,
							number,
							number,
						],
						state,
					};
					const engine = yield* createEngineFixtureFx({
						config: prepared,
						initial: {
							kind: "restore",
							checkpoint: valid,
						},
					});
					const before = engine.readCheckpointFn();
					const corrupted = {
						...valid,
						state: {
							...state,
							jobs: state.jobs.map((job) => ({
								...job,
								durationMs,
								remainingMs,
							})),
						},
					};
					const input = {
						config: readCoreGameConfigFn(prepared),
						preferences: {
							cheats: false,
							simpleMode: false,
						},
						initial: {
							kind: "restore",
							checkpoint: corrupted,
						},
					};
					if (wireReject) expect(encodeEngineMessageFn(input).ok).toBe(false);
					else {
						const result = yield* readEngineAdmissionFx({
							config: prepared,
							checkpoint: corrupted,
						});
						expect(Result.isFailure(result)).toBe(true);
						if (Result.isFailure(result))
							expect(result.failure).toEqual({
								code: EngineErrorCode.InvalidRuntime,
							});
					}
					expect(engine.readCheckpointFn()).toEqual(before);
				}),
			),
		);
	},
);
