import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { advanceDeliveriesRuntimeFx } from "~/production-delivery/fx/advanceDeliveriesRuntimeFx";
import type { settleItemDeliveryRuntimeFx } from "~/production-delivery/fx/settleItemDeliveryRuntimeFx";
import { returningFn, runtimeFn } from "./advanceDeliveriesRuntimeFx.test/fixtures";

// Use the declared settlement boundary, which permits an optional ordered event batch.
const { settleMock } = vi.hoisted(() => ({
	settleMock:
		vi.fn<
			(
				props: settleItemDeliveryRuntimeFx.Props,
			) => Effect.Effect<settleItemDeliveryRuntimeFx.Result>
		>(),
}));
vi.mock("~/production-delivery/fx/settleItemDeliveryRuntimeFx", () => ({
	settleItemDeliveryRuntimeFx: settleMock,
}));

it("resolves later step-start IDs and generations from each settled population, excluding new identities", () => {
	const a = {
		...returningFn(0, 100),
		id: "a",
	};
	const b = {
		...returningFn(1, 100),
		id: "b",
	};
	const c = {
		...returningFn(2, 100),
		id: "c",
	};
	const e = {
		...returningFn(3, 100),
		id: "e",
	};
	const pending = {
		...returningFn(4, 300),
		id: "pending",
	};
	const created = {
		...returningFn(5, 0),
		id: "created",
	};
	const revised = {
		...c,
		revision: "revised",
		location: {
			...c.location,
			generation: 7,
			remainingDurationMs: 0,
		},
	};
	const removedEvent: GameEventSchema.Type = {
		type: "item:removed",
		snapshot: b,
	};
	const revisedEvent: GameEventSchema.Type = {
		type: "item:removed",
		snapshot: revised,
	};
	const runtime = runtimeFn([
		pending,
		e,
		c,
		b,
		a,
	]);
	let afterFirst = runtime;
	settleMock.mockImplementation(({ itemId, generation, runtime: draft }) =>
		Effect.sync(() => {
			if (itemId === "a") {
				expect(generation).toBe(1);
				expect(
					draft.items.map((item) =>
						item.location.scope === "delivery"
							? item.location.remainingDurationMs
							: undefined,
					),
				).toEqual([
					200,
					0,
					0,
					0,
					0,
				]);
				afterFirst = {
					...draft,
					items: [
						{
							...pending,
							location: {
								...pending.location,
								remainingDurationMs: 200,
							},
						},
						created,
						revised,
						{
							...e,
							location: e.location.origin,
						},
						{
							...a,
							location: a.location.origin,
						},
					],
				};
				return [
					{
						status: "returned",
					},
					afterFirst,
					[
						removedEvent,
					],
				] as const;
			}
			expect(itemId).toBe("c");
			expect(generation).toBe(7);
			expect(draft).toBe(afterFirst);
			return [
				{
					status: "returned",
				},
				{
					...draft,
					items: draft.items.filter((item) => item.id !== "c"),
				},
				[
					revisedEvent,
				],
			] as const;
		}),
	);
	const result = Effect.runSync(advanceDeliveriesRuntimeFx(runtime));
	expect(settleMock.mock.calls.map(([props]) => props.itemId)).toEqual([
		"a",
		"c",
	]);
	expect(result.events).toEqual([
		removedEvent,
		revisedEvent,
	]);
	expect(result.runtime.items.map(({ id }) => id)).toEqual([
		"pending",
		"created",
		"e",
		"a",
	]);
	expect(result.runtime.items[1]).toBe(created);
	expect(runtime.items).toEqual([
		pending,
		e,
		c,
		b,
		a,
	]);
});
