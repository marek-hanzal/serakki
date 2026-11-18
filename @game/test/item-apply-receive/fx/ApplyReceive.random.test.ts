import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
	InteractionTestUids as U,
	exactDropCommandFn,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	createConfigFn,
	initialCheckpoint,
	createRandomFixtureFx,
} from "./ApplyReceive.random.test/fixture";
const L = {
	replace: 602,
	life: 701,
} as const;
// Fixed xoshiro128** vectors from the public [1,2,3,4] seed, not a TS RNG executor.
const words = {
	one: [
		7,
		0,
		1026,
		12288,
	],
	two: [
		12295,
		1029,
		1029,
		25165824,
	],
	sixteen: [
		3896252747,
		3078720449,
		4211953846,
		2204746457,
	],
	thirtyTwo: [
		1472174315,
		2115509871,
		1347784903,
		1700961000,
	],
};
describe("interaction random stream lifecycle", () => {
	it("advances successful reusable-item rolls and resumes the same stream after save/load", async () => {
		const config = createConfigFn();
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const live = yield* createRandomFixtureFx(config),
						first = live.repeatFn(8),
						saved = live.readCheckpointFn(),
						second = live.repeatFn(8),
						after = live.readCheckpointFn();
					expect(
						new Set(
							[
								...first,
								...second,
							].flat(),
						).size,
					).toBe(2);
					expect(
						[
							...first,
							...second,
						].some((output) => output.length === 0),
					).toBe(true);
					expect(
						saved.state.items.find(({ id }) => id === 1002)?.counters?.[L.life]?.value,
					).toBe(24);
					expect(
						after.state.items.find(({ id }) => id === 1002)?.counters?.[L.life]?.value,
					).toBe(16);
					expect(after.state.items.find(({ id }) => id === 1001)).toMatchObject({
						id: 1001,
						revision: expect.any(Number),
					});
					expect(saved.random).toEqual(words.sixteen);
					expect(after.random).toEqual(words.thirtyTwo);
					const restored = yield* createRandomFixtureFx(config, saved);
					expect(restored.repeatFn(8)).toEqual(second);
					expect(restored.readCheckpointFn()).toEqual(after);
				}),
			),
		);
	});
	it("preserves a nonzero cursor and the whole candidate across blocked retries and hydration", async () => {
		const config = createConfigFn(true);
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const live = yield* createRandomFixtureFx(config);
					expect(live.interactionFn().reply.outcome.kind).toBe("ok");
					const before = live.readCheckpointFn();
					for (let index = 0; index < 2; index++) {
						expect(live.interactionFn().reply.outcome).toMatchObject({
							kind: "error",
							error: expect.arrayContaining([
								EngineErrorCode.PlacementUnavailableError,
							]),
						});
						const rejected = live.readCheckpointFn();
						expect(rejected.state).toEqual(before.state);
						expect(rejected.sequence).toBe(before.sequence);
						expect(rejected.random).toEqual(before.random);
						expect(rejected.identityCursor).toBeGreaterThan(before.identityCursor);
					}
					const saved = live.readCheckpointFn();
					expect(saved.random).toEqual(words.one);
					expect(saved.identityCursor).toBeGreaterThan(initialCheckpoint.identityCursor);
					live.removeOutputsFn();
					const accepted = live.interactionFn();
					expect(accepted.reply.outcome.kind).toBe("ok");
					const restored = yield* createRandomFixtureFx(config, saved);
					expect(restored.interactionFn().reply.outcome).toMatchObject({
						kind: "error",
						error: expect.arrayContaining([
							EngineErrorCode.PlacementUnavailableError,
						]),
					});
					restored.removeOutputsFn();
					const retried = restored.interactionFn();
					expect(retried.reply.outcome.kind).toBe("ok");
					expect(retried.output).toEqual(accepted.output);
					expect(restored.readCheckpointFn().random).toEqual(
						live.readCheckpointFn().random,
					);
				}),
			),
		);
	});
	it("preserves the exact world stream while another interaction issues a fresh replacement identity", async () => {
		const base = createConfigFn();
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				[U.target]: {
					...base.items[U.target],
					interactions: [
						{
							uid: L.replace,
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: U.source,
							},
							dragged: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "remove",
													},
												],
											},
										],
									},
								],
							},
							receiver: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										weight: 1,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "replace",
														itemUid: U.result,
													},
												],
											},
										],
									},
								],
							},
						},
					],
				},
			},
		});
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createRandomFixtureFx(config);
					expect(fixture.interactionFn().reply.outcome.kind).toBe("ok");
					const before = fixture.readCheckpointFn(),
						source = before.state.items.find(({ id }) => id === 1002)!,
						target = before.state.items.find(({ id }) => id === 1001)!;
					expect(fixture.dropFn(exactDropCommandFn(source, target)).result.kind).toBe(
						"interaction",
					);
					const after = fixture.readCheckpointFn();
					expect(after.state.items.some(({ id }) => id === 1001)).toBe(false);
					const replacement = after.state.items.find(
						({ itemUid }) => itemUid === U.result,
					);
					expect(replacement).toBeDefined();
					expect(replacement?.id).not.toBe(target.id);
					expect(replacement?.revision).not.toBe(target.revision);
					expect(after.random).toEqual(words.two);
					expect(after.random).not.toEqual(initialCheckpoint.random);
				}),
			),
		);
	});
});
