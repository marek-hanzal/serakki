import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { exactDropCommandFn } from "~test/item-apply-receive/support/createInteractionTestConfig";

import {
	createConfigFn,
	initialState,
	interactionFx,
	repeatFx,
	saveFx,
	removeOutputsFx,
} from "./ApplyReceive.random.test/fixture";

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
					state: initialState,
				}),
			),
		);
		// Fixed saved participant identities make this an exact reproducible stream,
		// not a statistical sample of ambient randomness.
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
		expect(
			live.saved.items.find(({ id }) => id === "stable-target")?.counters?.life.value,
		).toBe(24);
		expect(
			live.runtime.items.find(({ id }) => id === "stable-target")?.counters?.life.value,
		).toBe(16);
		expect(live.runtime.items.find((item) => item.id === "reusable-source")).toMatchObject({
			interactionSequence: 16,
		});
		const restored = Effect.runSync(
			repeatFx(8).pipe(
				useGameFx({
					config,
					state: live.saved,
				}),
			),
		);
		expect(restored).toEqual(live.second);
	});

	it("preserves a nonzero cursor and the whole candidate across blocked retries and hydration", () => {
		const config = createConfigFn(true);
		const live = Effect.runSync(
			Effect.gen(function* () {
				yield* interactionFx();
				const before = yield* readRuntimeFx();
				for (let index = 0; index < 2; index++) {
					const rejected = yield* Effect.result(interactionFx());
					expect(Result.isFailure(rejected)).toBe(true);
					if (Result.isFailure(rejected))
						expect(rejected.failure).toMatchObject({
							_tag: "PlacementUnavailableError",
						});
					expect(yield* readRuntimeFx()).toBe(before);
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
					state: initialState,
				}),
			),
		);
		expect(
			live.saved.items.find((item) => item.id === "reusable-source")?.interactionSequence,
		).toBe(1);
		const restored = Effect.runSync(
			Effect.gen(function* () {
				expect(Result.isFailure(yield* Effect.result(interactionFx()))).toBe(true);
				yield* removeOutputsFx();
				return yield* interactionFx();
			}).pipe(
				useGameFx({
					config,
					state: live.saved,
				}),
			),
		);
		expect(restored).toEqual(live.outcome);
	});

	it("starts a fresh identity stream when another interaction replaces its definition", () => {
		const base = createConfigFn();
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				target: {
					...timeConditions,
					...base.items.target,
					interactions: [
						{
							uid: "interaction:aa1da81bdba7cfc10d356ab9",
							on: "apply" as const,
							selector: {
								type: "item",
								itemUid: "source",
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
														itemUid: "result",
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
				const source = runtime.items.find((item) => item.id === "stable-target")!;
				const target = runtime.items.find((item) => item.id === "reusable-source")!;
				const result = yield* dropItemFx(exactDropCommandFn(source, target));
				expect(result.kind).toBe("interaction");
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config,
					state: initialState,
				}),
			),
		);
		expect(result.items.some(({ id }) => id === "reusable-source")).toBe(false);
		expect(
			result.items.find(({ item }) => item.uid === "result")?.interactionSequence,
		).toBeUndefined();
	});
});
