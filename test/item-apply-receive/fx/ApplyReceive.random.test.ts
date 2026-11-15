import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { makeGameRandomFx } from "~/game-random/fx/makeGameRandomFx";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { exactDropCommandFn } from "~test/item-apply-receive/support/createInteractionTestConfig";

import {
	createConfigFn,
	initialCheckpoint,
	interactionFx,
	repeatFx,
	saveFx,
	removeOutputsFx,
} from "./ApplyReceive.random.test/fixture";

const L = {
	replace: 602,
	life: 701,
} as const;
const expectedWordsFn = (initial: GameRandomStateSchema.Type, draws: number) =>
	Effect.runSync(
		Effect.gen(function* () {
			const random = yield* makeGameRandomFx(initial);
			for (let draw = 0; draw < draws; draw++) random.random.nextDoubleUnsafe();
			return yield* random.readState;
		}),
	);
describe("interaction random stream lifecycle", () => {
	it("advances successful reusable-item rolls and resumes the same stream after save/load", () => {
		const config = createConfigFn();
		const live = Effect.runSync(
			Effect.gen(function* () {
				const first = yield* repeatFx(8);
				const saved = yield* saveFx();
				const second = yield* repeatFx(8);
				const runtime = yield* readRuntimeFx();
				return {
					first,
					saved,
					second,
					runtime,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint: initialCheckpoint,
				}),
			),
		);
		// The complete checkpoint owns the world stream; identities do not seed it.
		expect(
			new Set(
				[
					...live.first,
					...live.second,
				].flat(),
			).size,
		).toBe(2);
		expect(
			[
				...live.first,
				...live.second,
			].some((output) => output.length === 0),
		).toBe(true);
		expect(live.saved.state.items.find(({ id }) => id === 1002)?.counters?.[L.life].value).toBe(
			24,
		);
		expect(live.runtime.items.find(({ id }) => id === 1002)?.counters?.[L.life].value).toBe(16);
		expect(live.runtime.items.find((item) => item.id === 1001)).toMatchObject({
			id: 1001,
			revision: expect.any(Number),
		});
		expect(live.saved.random).toEqual(expectedWordsFn(initialCheckpoint.random, 16));
		const restored = Effect.runSync(
			Effect.gen(function* () {
				const output = yield* repeatFx(8);
				return {
					output,
					checkpoint: yield* saveFx(),
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint: live.saved,
				}),
			),
		);
		expect(restored.output).toEqual(live.second);
		expect(restored.checkpoint.random).toEqual(expectedWordsFn(live.saved.random, 16));
	});

	it("preserves a nonzero cursor and the whole candidate across blocked retries and hydration", () => {
		const config = createConfigFn(true);
		const live = Effect.runSync(
			Effect.gen(function* () {
				yield* interactionFx();
				const before = yield* readRuntimeFx();
				const beforeCheckpoint = yield* saveFx();
				for (let index = 0; index < 2; index++) {
					const rejected = yield* Effect.result(interactionFx());
					expect(Result.isFailure(rejected)).toBe(true);
					if (Result.isFailure(rejected))
						expect(rejected.failure).toMatchObject({
							_tag: "PlacementUnavailableError",
						});
					expect(yield* readRuntimeFx()).toBe(before);
					const rejectedCheckpoint = yield* saveFx();
					expect(rejectedCheckpoint.random).toEqual(beforeCheckpoint.random);
					expect(rejectedCheckpoint.identityCursor).toBeGreaterThan(
						beforeCheckpoint.identityCursor,
					);
				}
				const saved = yield* saveFx();
				yield* removeOutputsFx();
				const output = yield* interactionFx();
				return {
					saved,
					outcome: output,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint: initialCheckpoint,
				}),
			),
		);
		expect(live.saved.random).toEqual(expectedWordsFn(initialCheckpoint.random, 1));
		expect(live.saved.identityCursor).toBeGreaterThan(initialCheckpoint.identityCursor);
		const restored = Effect.runSync(
			Effect.gen(function* () {
				expect(Result.isFailure(yield* Effect.result(interactionFx()))).toBe(true);
				yield* removeOutputsFx();
				return yield* interactionFx();
			}).pipe(
				useGameFx({
					config,
					checkpoint: live.saved,
				}),
			),
		);
		expect(restored).toEqual(live.outcome);
	});

	it("preserves the exact world stream while another interaction issues a fresh replacement identity", () => {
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
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* interactionFx();
				const runtime = yield* readRuntimeFx();
				const source = runtime.items.find((item) => item.id === 1002)!;
				const target = runtime.items.find((item) => item.id === 1001)!;
				const result = yield* dropItemFx(exactDropCommandFn(source, target));
				expect(result.kind).toBe("interaction");
				return {
					runtime: yield* readRuntimeFx(),
					checkpoint: yield* saveFx(),
					source,
					target,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint: initialCheckpoint,
				}),
			),
		);
		expect(result.runtime.items.some(({ id }) => id === 1001)).toBe(false);
		const replacement = result.runtime.items.find(({ item }) => item.uid === U.result);
		expect(replacement).toBeDefined();
		expect(replacement?.id).not.toBe(result.target.id);
		expect(replacement?.revision).not.toBe(result.target.revision);
		expect(result.checkpoint.random).toEqual(expectedWordsFn(initialCheckpoint.random, 2));
		expect(result.checkpoint.random).not.toEqual(initialCheckpoint.random);
	});
});
