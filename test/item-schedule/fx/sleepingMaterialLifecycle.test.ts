import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { removeRuntimeItemFx } from "~/game-runtime/fx/removeRuntimeItemFx";
import { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { boardFn, startMaterialJobFx } from "./materialExpirySettlement.test/fixture";
import { createTemporaryMaterialLifecycleTestConfig } from "./temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";

const base = createTemporaryMaterialLifecycleTestConfig();
const config = GameConfigSchema.parse({
	...base,
	items: {
		...base.items,
		owner: {
			...base.items.owner,
			lifetime: {
				durationMs: 5000,
			},
			interval: {
				intervalMs: 2500,
			},
		},
	},
});

const transformFx = Effect.fn("transformSleepingMaterialTestOwnerFx")(function* ({
	ownerItemId,
	operation,
}: {
	readonly ownerItemId: string;
	readonly operation:
		| {
				readonly type: "stack";
				readonly itemUid: string;
		  }
		| {
				readonly type: "restore";
		  };
}) {
	const stack = yield* ItemStackFx;
	return yield* modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const transformed = yield* stack.applyFx({
				...operation,
				ownerItemId,
				runtime,
			});
			return [
				transformed.activatedItemId,
				transformed.runtime,
				transformed.facts,
			] as const;
		}),
	);
});

it("settles committed material expiry against a sleeping producer and never resurrects its aborted Job on restore", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startMaterialJobFx();
			const original = yield* readRuntimeFx();
			const topId = yield* transformFx({
				ownerItemId: "owner",
				operation: {
					type: "stack",
					itemUid: "blocker",
				},
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 600,
			});
			const sleeping = yield* readRuntimeFx();
			yield* transformFx({
				ownerItemId: topId!,
				operation: {
					type: "restore",
				},
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 1000,
			});
			return {
				original,
				sleeping,
				restored: yield* readRuntimeFx(),
				topId,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result.sleeping.jobs).toEqual([]);
	expect(result.sleeping.items.find((item) => item.id === "owner")?.location).toEqual({
		scope: "stack",
		ownerItemId: result.topId,
	});
	expect(result.sleeping.items.find((item) => item.id === "owner")?.schedule).toEqual(
		result.original.items.find((item) => item.id === "owner")?.schedule,
	);
	expect(result.sleeping.items.some((item) => item.id === "input")).toBe(false);
	expect(result.sleeping.items.filter((item) => item.item.uid === "residue")).toHaveLength(1);
	expect(result.restored.jobs).toEqual([]);
	expect(result.restored.items.find((item) => item.id === "owner")?.location).toEqual(boardFn(0));
	expect(result.restored.items.find((item) => item.id === "owner")?.schedule).toMatchObject({
		remainingDurationMs: 4000,
		remainingIntervalMs: 1500,
	});
	expect(result.restored.items.some((item) => item.item.uid === "product")).toBe(false);
});

it("keeps blocked sleeping material expiry at zero across save/load and restore, then aborts once space is available", () => {
	const blocked = Effect.runSync(
		Effect.gen(function* () {
			yield* startMaterialJobFx();
			const topId = yield* transformFx({
				ownerItemId: "owner",
				operation: {
					type: "stack",
					itemUid: "blocker",
				},
			});
			for (const x of [
				1,
				2,
			])
				yield* spawnItemFx({
					id: `blocker:${x}`,
					itemUid: "blocker",
					location: boardFn(x),
				});
			yield* runTickRuntimeByFx({
				elapsedMs: 800,
			});
			return {
				runtime: yield* readRuntimeFx(),
				topId,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(blocked.runtime.jobs).toEqual([
		expect.objectContaining({
			remainingMs: 1000,
		}),
	]);
	expect(
		blocked.runtime.items.find((item) => item.id === "input")?.schedule?.remainingDurationMs,
	).toBe(0);
	expect(blocked.runtime.items.some((item) => item.item.uid === "residue")).toBe(false);

	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			const reloaded = yield* readRuntimeFx();
			yield* transformFx({
				ownerItemId: blocked.topId!,
				operation: {
					type: "restore",
				},
			});
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			const restored = yield* readRuntimeFx();
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const removed = yield* removeRuntimeItemFx({
						item: runtime.items.find((item) => item.id === "blocker:1")!,
						runtime,
					});
					return [
						undefined,
						removed.runtime,
						removed.events,
					] as const;
				}),
			);
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			return {
				reloaded,
				restored,
				settled: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
				state: fromRuntimeFn({
					runtime: blocked.runtime,
				}),
			}),
		),
	);

	for (const runtime of [
		result.reloaded,
		result.restored,
	]) {
		expect(runtime.jobs).toEqual(blocked.runtime.jobs);
		expect(
			runtime.items.find((item) => item.id === "input")?.schedule?.remainingDurationMs,
		).toBe(0);
		expect(runtime.items.some((item) => item.item.uid === "residue")).toBe(false);
	}
	expect(result.restored.items.find((item) => item.id === "owner")?.location).toEqual(boardFn(0));
	expect(result.settled.jobs).toEqual([]);
	expect(result.settled.items.some((item) => item.id === "input")).toBe(false);
	expect(result.settled.items.filter((item) => item.item.uid === "residue")).toHaveLength(1);
	expect(result.settled.items.some((item) => item.item.uid === "product")).toBe(false);
});
