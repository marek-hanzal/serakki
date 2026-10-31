import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { withdrawLineInputFx } from "~/production-input/fx/withdrawLineInputFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import {
	configFn,
	originFn,
	stateFn,
} from "~test/production-input/fx/autofillMaterialSubtree.test/fixture";
import { useGameFx } from "~test/support/useGameFx";

const receiver = {
	ownerItemId: "receiver",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "recycle",
	}),
};

const dispatchFx = Effect.fn("dispatchFx")(function* (
	lineUid: string | null = null,
	queued = true,
) {
	yield* setLineSelectionFx({
		ownerItemId: "source",
		selection: "default",
		productionUid: lineUid,
	});
	const before = yield* readRuntimeFx();
	if (queued) yield* enqueueLineFx(receiver);
	else
		yield* autofillLineInputFx({
			...receiver,
			inputIndex: 0,
		});
	yield* advanceRuntimeElapsedFx({
		elapsedMs: 100,
	});
	const outbound = yield* readRuntimeFx();
	const source = outbound.items.find(({ id }) => id === "source");
	if (source?.location.scope !== "delivery" || source.location.phase !== "outbound") {
		return yield* Effect.die(new Error("Expected the buffered producer to enter delivery."));
	}
	expect(outbound.items.find(({ id }) => id === "water")).toEqual(
		before.items.find(({ id }) => id === "water"),
	);
	expect(outbound.items).toHaveLength(before.items.length);
	expect(outbound.defaultProductionByOwnerItemId).toEqual(before.defaultProductionByOwnerItemId);
	return {
		before,
		location: source.location,
	};
});

const settleDeliveryFx = Effect.fn("settleDeliveryFx")(function* (lineUid: string | null = null) {
	const dispatched = yield* dispatchFx(lineUid, false);
	yield* advanceRuntimeElapsedFx({
		elapsedMs: dispatched.location.remainingDurationMs,
	});
	const stored = yield* readRuntimeFx();
	expect(stored.jobs).toEqual([]);
	expect(stored.items.find(({ id }) => id === "source")?.location).toMatchObject({
		scope: "input",
		ownerItemId: "receiver",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "recycle",
		}),
	});
	expect(stored.items.find(({ id }) => id === "water")).toEqual(
		dispatched.before.items.find(({ id }) => id === "water"),
	);
	expect(stored.defaultProductionByOwnerItemId).toEqual(
		dispatched.before.defaultProductionByOwnerItemId,
	);
	return dispatched;
});

describe("Autofill material subtree ownership", () => {
	it.each([
		null,
		"line:workshop:alternate",
	])(
		"discards a consumed producer's buffer and Default %s only when its job starts",
		(lineUid) => {
			Effect.runSync(
				Effect.gen(function* () {
					yield* settleDeliveryFx(lineUid);
					yield* enqueueLineFx(receiver);
					yield* advanceRuntimeElapsedFx({
						elapsedMs: 100,
					});
					const started = yield* readRuntimeFx();
					expect(started.items.find(({ id }) => id === "source")?.location.scope).toBe(
						"job",
					);
					expect(started.items.some(({ id }) => id === "water")).toBe(false);
					expect(Object.hasOwn(started.defaultProductionByOwnerItemId, "source")).toBe(
						false,
					);
					yield* advanceRuntimeElapsedFx({
						elapsedMs: 1_000,
					});
					const completed = yield* readRuntimeFx();
					expect(completed.jobs).toEqual([]);
					expect(completed.items.map(({ id }) => id)).toEqual([
						"receiver",
					]);
				}).pipe(
					useGameFx({
						config: configFn("consume"),
						state: stateFn(originFn()),
					}),
				),
			);
		},
	);
});

it.each([
	null,
	"line:workshop:alternate",
])(
	"preserves a reserved producer, its buffer and Default %s through delivery and completion",
	(lineUid) => {
		const origin = originFn();
		const config = configFn("reserve");
		Effect.runSync(
			Effect.gen(function* () {
				const dispatched = yield* settleDeliveryFx(lineUid);
				expect(dispatched.location.origin).toEqual(origin);
				yield* enqueueLineFx(receiver);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const started = yield* readRuntimeFx();
				expect(started.items.find(({ id }) => id === "source")?.location.scope).toBe(
					"reserved",
				);
				expect(started.items.find(({ id }) => id === "water")).toEqual(
					dispatched.before.items.find(({ id }) => id === "water"),
				);
				expect(started.defaultProductionByOwnerItemId).toEqual(
					dispatched.before.defaultProductionByOwnerItemId,
				);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1_000,
				});
				const completed = yield* readRuntimeFx();
				expect(completed.jobs).toEqual([]);
				expect(completed.items.find(({ id }) => id === "source")).toMatchObject({
					location: {
						scope: "board",
					},
				});
				expect(completed.items.find(({ id }) => id === "water")).toEqual(
					dispatched.before.items.find(({ id }) => id === "water"),
				);
				expect(completed.defaultProductionByOwnerItemId).toEqual(
					dispatched.before.defaultProductionByOwnerItemId,
				);
				expect(
					readEffectiveLineFn({
						ownerItemId: "source",
						ownerItem: config.items.workshop,
						runtime: completed,
					})?.sourceUid,
				).toBe(lineUid ?? undefined);
			}).pipe(
				useGameFx({
					config,
					state: stateFn(origin),
				}),
			),
		);
	},
);
it("returns the same producer and buffer to its Board lease when the queue is cleared", () => {
	const origin = originFn();
	Effect.runSync(
		Effect.gen(function* () {
			const dispatched = yield* dispatchFx();
			yield* clearItemJobQueueFx({
				ownerItemId: "receiver",
			});
			const canceled = yield* readRuntimeFx();
			expect(canceled.items.find(({ id }) => id === "source")?.location).toMatchObject({
				scope: "delivery",
				phase: "returning",
				origin,
			});
			expect(canceled.defaultProductionByOwnerItemId).toEqual(
				dispatched.before.defaultProductionByOwnerItemId,
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1_000,
			});
			const returned = yield* readRuntimeFx();
			expect(returned.jobQueue).toEqual([]);
			expect(returned.jobs).toEqual([]);
			expect(returned.items.find(({ id }) => id === "source")).toMatchObject({
				location: origin,
			});
			expect(returned.items.find(({ id }) => id === "water")).toEqual(
				dispatched.before.items.find(({ id }) => id === "water"),
			);
			expect(returned.items).toHaveLength(dispatched.before.items.length);
			expect(returned.defaultProductionByOwnerItemId).toEqual(
				dispatched.before.defaultProductionByOwnerItemId,
			);
		}).pipe(
			useGameFx({
				config: configFn("reserve"),
				state: stateFn(origin),
			}),
		),
	);
});

it.each([
	null,
	"line:workshop:alternate",
])("withdraws the stored producer with its buffer and Default %s intact", (lineUid) => {
	Effect.runSync(
		Effect.gen(function* () {
			const dispatched = yield* settleDeliveryFx(lineUid);
			expect(
				yield* withdrawLineInputFx({
					ownerItemId: "receiver",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "recycle",
					}),
					inputIndex: 0,
				}),
			).toEqual({
				withdrawnItemCount: 1,
			});
			const returned = yield* readRuntimeFx();
			expect(returned.items.find(({ id }) => id === "source")?.location.scope).toBe("board");
			expect(returned.items.find(({ id }) => id === "water")).toEqual(
				dispatched.before.items.find(({ id }) => id === "water"),
			);
			expect(returned.defaultProductionByOwnerItemId).toEqual(
				dispatched.before.defaultProductionByOwnerItemId,
			);
			expect(returned.jobQueue).toEqual([]);
			expect(returned.jobs).toEqual([]);
		}).pipe(
			useGameFx({
				config: configFn("reserve"),
				state: stateFn(originFn()),
			}),
		),
	);
});
