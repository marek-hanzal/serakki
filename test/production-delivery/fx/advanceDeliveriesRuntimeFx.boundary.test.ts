import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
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

it.each([
	false,
	true,
])("keeps live IDs and generations (index=%s)", (prepared) => {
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
						{
							...e,
							location: e.location.origin,
						},
						revised,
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
	const index = Effect.runSync(createRuntimeItemIndexFx());
	if (prepared) index.readPopulationFn(runtime.items);
	const advancement = advanceDeliveriesRuntimeFx(runtime);
	const result = Effect.runSync(
		prepared ? advancement.pipe(Effect.provideService(RuntimeItemIndexFx, index)) : advancement,
	);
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

// A ready delivery must wait for its leased origin's cadence, including on the return leg.
it.each([
	false,
	true,
])("uses the origin cadence (index=%s)", (prepared) => {
	const sleeping = returningFn(150, 0);
	const current = returningFn(0, 100);
	const crossing = {
		...sleeping,
		location: {
			...sleeping.location,
			returnFrom: current.location.origin,
		},
	};
	const runtime = runtimeFn([
		crossing,
		current,
	]);
	settleMock.mockClear();
	settleMock.mockImplementation(({ runtime: draft }) =>
		Effect.succeed([
			{
				status: "ignored",
			},
			draft,
		] as const),
	);
	const index = Effect.runSync(createRuntimeItemIndexFx());
	if (prepared) index.readPopulationFn(runtime.items);
	const advancement = advanceDeliveriesRuntimeFx(
		runtime,
		new Set([
			current.location.origin.space,
		]),
	);
	const result = Effect.runSync(
		prepared ? advancement.pipe(Effect.provideService(RuntimeItemIndexFx, index)) : advancement,
	);
	const calls = settleMock.mock.calls.map(([props]) => props.itemId);
	expect(calls).toEqual([
		current.id,
	]);
	expect(result.runtime.items[0]).toBe(crossing);
	expect(result.runtime.items[1]?.location).toMatchObject({
		remainingDurationMs: 0,
	});
});
