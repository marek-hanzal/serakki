import { constantConditions } from "~test/condition/support/constantConditions";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";

import {
	createConfigFn,
	initialState,
	mergeFx,
	repeatFx,
	saveFx,
	removeOutputsFx,
} from "./mergeItemsFx.random.test/fixture";

describe("merge random stream lifecycle", () => {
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
		expect(new Set(live.first.flat()).size).toBe(2);
		expect(live.runtime.items.find((item) => item.id === "reusable-source")).toMatchObject({
			mergeSequence: 16,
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
				yield* mergeFx();
				const before = yield* readRuntimeFx();
				for (let index = 0; index < 2; index++) {
					const rejected = yield* Effect.result(mergeFx());
					expect(Result.isFailure(rejected)).toBe(true);
					if (Result.isFailure(rejected))
						expect(rejected.failure).toMatchObject({
							_tag: "PlacementUnavailableError",
						});
					expect(yield* readRuntimeFx()).toBe(before);
				}
				const saved = yield* saveFx();
				yield* removeOutputsFx();
				const output = yield* mergeFx();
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
		expect(live.saved.items.find((item) => item.id === "reusable-source")?.mergeSequence).toBe(
			1,
		);
		const restored = Effect.runSync(
			Effect.gen(function* () {
				expect(Result.isFailure(yield* Effect.result(mergeFx()))).toBe(true);
				yield* removeOutputsFx();
				return yield* mergeFx();
			}).pipe(
				useGameFx({
					config,
					state: live.saved,
				}),
			),
		);
		expect(restored).toEqual(live.outcome);
	});

	it("starts a fresh identity stream when another merge replaces its definition", () => {
		const base = createConfigFn();
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				target: {
					...constantConditions,
					...base.items.target,
					merge: [
						{
							uid: "merge:aa1da81bdba7cfc10d356ab9",
							on: "dragged" as const,
							first: "dragged",
							target: {
								type: "item",
								itemUid: "source",
							},
							dragged: [
								{
									lineUid: "merge-line:aa1da81bdba7cfc10d356ab9:dragged",
									weight: 1,
								},
							],
							receiver: [
								{
									lineUid: "merge-line:aa1da81bdba7cfc10d356ab9:target",
									weight: 1,
								},
							],
						},
					],
					lines: [
						{
							uid: "merge-line:aa1da81bdba7cfc10d356ab9:target",
							title: "target Merge",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: [
								{
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "replace",
													itemUid: "result",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
						{
							uid: "merge-line:aa1da81bdba7cfc10d356ab9:dragged",
							title: "dragged Merge",
							enable: "condition:always",
							disable: "condition:never",
							input: [],
							outcome: [
								{
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											type: "guaranteed",
											outcome: [
												{
													type: "remove",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					],
				},
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* mergeFx();
				const runtime = yield* readRuntimeFx();
				const source = runtime.items.find((item) => item.id === "stable-target")!;
				const target = runtime.items.find((item) => item.id === "reusable-source")!;
				yield* mergeItemsFx({
					sourceItemId: source.id,
					sourceRevision: source.revision,
					targetItemId: target.id,
					targetRevision: target.revision,
				});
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
			result.items.find(({ item }) => item.uid === "result")?.mergeSequence,
		).toBeUndefined();
	});
});
