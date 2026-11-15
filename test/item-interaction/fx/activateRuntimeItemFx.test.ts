import { Effect, Result } from "effect";
import { match } from "ts-pattern";
import { describe, expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { activateRuntimeItemFx } from "~/item-interaction/fx/activateRuntimeItemFx";
import { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const configFn = (patch: Partial<ItemSchema.Type> = {}) => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge];
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.forge]: {
				...forge,
				ui: "detail",
				trigger: "action",
				production: {
					...forge.production,
					lines: forge.production!.lines.map((line) => ({
						...line,
						runWhile: undefined,
					})),
				},
				...patch,
			},
		},
	});
};

const spawnOwnerFx = spawnItemFx({
	itemUid: U.forge,
	spaceUid: U.home,
	position: {
		x: 0,
		y: 0,
	},
});

const referenceFn = (item: RuntimeItemSchema.Type) => {
	return {
		itemId: item.id,
		itemUid: item.item.uid,
		location: item.location,
	};
};

describe("activateRuntimeItemFx", () => {
	it("uses trigger independently of presentation and refuses missing material without retained intent and starts only on a new complete attempt", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx;
				const action = yield* activateRuntimeItemFx({
					item: referenceFn(owner),
				});
				const unstarted = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const waiting = yield* readRuntimeFx();
				for (const [index, itemUid] of [
					U.water,
					U.water,
					U.water,
					U.tool,
				].entries())
					yield* spawnItemFx({
						itemUid,
						spaceUid: U.home,
						position: {
							x: index + 1,
							y: 0,
						},
					});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const started = yield* activateRuntimeItemFx({
					item: referenceFn(owner),
				});
				const delivering = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 2_000,
				});
				return {
					action,
					unstarted,
					waiting,
					delivering,
					started,
					after: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);
		expect(result.action).toBe("open");
		expect(result.started).toBe("accepted");
		expect(result.waiting.jobs).toHaveLength(0);
		expect(result.delivering.jobs).toHaveLength(1);
		expect(result.after.jobs).toHaveLength(0);
		expect(result.after.items.filter((item) => item.item.uid === U.water)).toHaveLength(0);
		expect(result.after.items.filter((item) => item.item.uid === U.tool)).toHaveLength(1);
	});

	it("Open never starts Production even when full Production is available", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx;
				const before = yield* readRuntimeFx();
				const projection = yield* readRuntimeItemPrimaryActionFx({
					item: owner,
					runtime: before,
				});
				const action = yield* activateRuntimeItemFx({
					item: referenceFn(owner),
				});
				return {
					before,
					projection,
					action,
					after: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: configFn({
						ui: "production",
						trigger: "open",
					}),
				}),
			),
		);
		expect(result.action).toBe("open");
		expect(result.projection.kind).toBe("none");
		expect(result.after).toBe(result.before);
	});

	it("opens the authored UI on absent, hidden, disabled or busy Action without changing canonical state", () => {
		const production = configFn().items[U.forge].production;
		if (production?.lines[0] === undefined)
			throw new Error("Expected a sole Action recipe fixture.");
		for (const [scenario, patch] of [
			[
				"absent",
				{
					trigger: "open",
					production: undefined,
				},
			],
			[
				"hidden",
				{
					production: {
						...production,
						lines: production.lines.map((line) => ({
							...line,
							visible: 1003,
						})),
					},
				},
			],
			[
				"disabled",
				{
					production: {
						...production,
						lines: production.lines.map((line) => ({
							...line,
							runWhile: 1003,
						})),
					},
				},
			],
			[
				"busy",
				{},
			],
		] as const) {
			const busy = scenario === "busy";
			const result = Effect.runSync(
				Effect.gen(function* () {
					const owner = yield* spawnOwnerFx;
					const reference = referenceFn(owner);
					if (busy) {
						for (const [index, itemUid] of [
							U.water,
							U.water,
							U.water,
							U.tool,
						].entries())
							yield* spawnItemFx({
								itemUid,
								spaceUid: U.home,
								position: {
									x: index + 1,
									y: 0,
								},
							});
						const seed = yield* activateRuntimeItemFx({
							item: reference,
						});
						expect(seed).toBe("accepted");
					}
					const before = yield* readRuntimeFx();
					const projection = yield* readRuntimeItemPrimaryActionFx({
						item: owner,
						runtime: before,
					});
					const action = yield* activateRuntimeItemFx({
						item: reference,
					});
					return {
						action,
						projection,
						before,
						after: yield* readRuntimeFx(),
					};
				}).pipe(
					useGameFx({
						config: configFn(patch),
					}),
				),
			);
			expect(result.projection, scenario).toMatchObject(
				scenario === "absent"
					? {
							kind: "none",
						}
					: {
							kind: "start-action-line",
							canStart: false,
						},
			);
			expect(result.action, scenario).toBe("open");
			expect(result.after, scenario).toBe(result.before);
		}
	});

	it("retires a stale owner and preserves invariant failures instead of disguising them as Open", () => {
		const invalid = configFn();
		const result = Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnOwnerFx;
				const before = yield* readRuntimeFx();
				const stale = yield* activateRuntimeItemFx({
					item: {
						...referenceFn(owner),
						itemUid: 201,
					},
				});
				const failure = yield* Effect.result(
					activateRuntimeItemFx({
						item: referenceFn(owner),
					}),
				);
				return {
					stale,
					failure,
					before,
					after: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: configFn({
						production: {
							...invalid.items[U.forge].production!,
							lines: invalid.items[U.forge].production!.lines.map((production) => ({
								...production,
								runWhile: 1001,
							})),
						},
						conditions: invalid.items[U.forge].conditions.map((condition) => ({
							...condition,
							root: match(condition.root)
								.returnType<typeof condition.root>()
								.with(
									{
										type: "group",
									},
									(root) => ({
										...root,
										children: [
											{
												type: "range",
												min: 1,
												not: false,
												query: {
													selector: {
														type: "item",
														itemUid: 202,
													},
													distance: "any",
												},
											},
										],
									}),
								)
								.otherwise((root) => root),
						})),
					}),
				}),
			),
		);
		expect(result.stale).toBe("stale");
		expect(Result.isFailure(result.failure)).toBe(true);
		if (Result.isFailure(result.failure))
			expect(result.failure.failure).toMatchObject({
				_tag: "ItemNotFoundError",
				itemUid: 202,
			});
		expect(result.after).toBe(result.before);
	});
});
