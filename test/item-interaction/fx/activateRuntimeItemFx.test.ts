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
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

const configFn = (patch: Partial<ItemSchema.Type> = {}) => {
	const base = createJobTestConfig();
	const forge = base.items.forge;
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...forge,
				ui: "detail",
				trigger: "default-production",
				production: {
					...forge.production,
					defaultLineUid: forge.production?.lines[0]?.uid,
					lines: forge.production!.lines.map((line) => ({
						...line,
						available: undefined,
					})),
				},
				...patch,
			},
		},
	});
};

const spawnOwnerFx = spawnItemFx({
	id: "owner",
	itemUid: "forge",
	location: {
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	},
});

const referenceFn = (item: RuntimeItemSchema.Type) => {
	if (item.location.scope !== "board") throw new Error("Expected a Board owner.");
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
					"water",
					"water",
					"water",
					"tool",
				].entries())
					yield* spawnItemFx({
						id: `input:${index}`,
						itemUid,
						location: {
							scope: "board",
							space: owner.location.scope === "board" ? owner.location.space : "",
							position: {
								x: index + 1,
								y: 0,
							},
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
		expect(result.after.items.filter((item) => item.item.uid === "water")).toHaveLength(0);
		expect(result.after.items.filter((item) => item.item.uid === "tool")).toHaveLength(1);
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

	it("opens the authored UI on absent, hidden, disabled or busy Default without changing canonical state", () => {
		const production = configFn().items.forge.production;
		if (production?.defaultLineUid === undefined)
			throw new Error("Expected an authored Default Production fixture.");
		const productionUid = production.defaultLineUid;
		for (const [scenario, patch] of [
			[
				"absent",
				{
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
							visible: "condition:nighttime",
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
							available: "condition:nighttime",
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
							"water",
							"water",
							"water",
							"tool",
						].entries())
							yield* spawnItemFx({
								id: `input:${index}`,
								itemUid,
								location: {
									...owner.location,
									position: {
										x: index + 1,
										y: 0,
									},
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
							kind: "start-default-line",
							productionUid,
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
						itemUid: "obsolete",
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
							...invalid.items.forge.production!,
							lines: invalid.items.forge.production!.lines.map((production) => ({
								...production,
								available: "condition:daytime",
							})),
						},
						conditions: invalid.items.forge.conditions.map((condition) => ({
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
														itemUid: "missing-definition",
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
				itemUid: "missing-definition",
			});
		expect(result.after).toBe(result.before);
	});
});
