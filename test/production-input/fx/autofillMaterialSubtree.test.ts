import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { withdrawLineInputFx } from "~/production-input/fx/withdrawLineInputFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readEffectiveLineFn } from "~/production-line/fn/readEffectiveLineFn";
import { setLineSelectionFx } from "~/production-line/fx/setLineSelectionFx";
import {
	configFn,
	originFn,
	stateFn,
} from "~test/production-input/fx/autofillMaterialSubtree.test/fixture";
import { useGameFx } from "~test/support/useGameFx";

const dispatchFx = Effect.fn("dispatchFx")(function* (lineUid: string | null = null) {
	yield* setLineSelectionFx({
		ownerItemId: "source",
		selection: "default",
		lineUid,
	});
	const before = yield* readRuntimeFx();
	yield* enqueueLineFx({
		ownerItemId: "receiver",
		lineUid: "recycle",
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
	expect(outbound.defaultLineByOwnerItemId).toEqual(before.defaultLineByOwnerItemId);
	return {
		before,
		location: source.location,
	};
});

const settleDeliveryFx = Effect.fn("settleDeliveryFx")(function* (lineUid: string | null = null) {
	const dispatched = yield* dispatchFx(lineUid);
	yield* advanceRuntimeElapsedFx({
		elapsedMs: dispatched.location.remainingDurationMs,
	});
	const stored = yield* readRuntimeFx();
	expect(stored.jobs).toEqual([]);
	expect(stored.items.find(({ id }) => id === "source")?.location).toMatchObject({
		scope: "input",
		ownerItemId: "receiver",
		lineUid: "recycle",
	});
	expect(stored.items.find(({ id }) => id === "water")).toEqual(
		dispatched.before.items.find(({ id }) => id === "water"),
	);
	expect(stored.defaultLineByOwnerItemId).toEqual(dispatched.before.defaultLineByOwnerItemId);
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
					yield* advanceRuntimeElapsedFx({
						elapsedMs: 100,
					});
					const started = yield* readRuntimeFx();
					expect(started.items.find(({ id }) => id === "source")?.location.scope).toBe(
						"job",
					);
					expect(started.items.some(({ id }) => id === "water")).toBe(false);
					expect(Object.hasOwn(started.defaultLineByOwnerItemId, "source")).toBe(false);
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
				expect(started.defaultLineByOwnerItemId).toEqual(
					dispatched.before.defaultLineByOwnerItemId,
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
				expect(completed.defaultLineByOwnerItemId).toEqual(
					dispatched.before.defaultLineByOwnerItemId,
				);
				expect(
					readEffectiveLineFn({
						ownerItemId: "source",
						ownerItem: config.items.workshop,
						runtime: completed,
					})?.uid,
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
			expect(canceled.defaultLineByOwnerItemId).toEqual(
				dispatched.before.defaultLineByOwnerItemId,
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
			expect(returned.defaultLineByOwnerItemId).toEqual(
				dispatched.before.defaultLineByOwnerItemId,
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
					lineUid: "recycle",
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
			expect(returned.defaultLineByOwnerItemId).toEqual(
				dispatched.before.defaultLineByOwnerItemId,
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
