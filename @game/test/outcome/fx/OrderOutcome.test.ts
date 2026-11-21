// long-file: 333 lines; one Order owner: producer choice, rollback, Interval repetition, candidate geometry and captured targets share the Order fixture; the formatter expands the receipts.
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { eventsFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import type { z } from "zod";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	configFn,
	order,
	productionUid,
	OrderTestUids as U,
	setupFx,
} from "./OrderOutcome.test/fixture";

const coinsFn = (checkpoint: CheckpointSchema.Type, itemId: number) =>
	checkpoint.state.items.find(({ id }) => id === itemId)?.counters?.[U.coins]?.value;
const atFn = (item: z.infer<typeof StateItemSchema>, x: number, y: number) => ({
	...item,
	location: {
		space: item.location.space,
		position: {
			x,
			y,
		},
	},
});
/** Restores `fixture` with edited (optionally reversed) Items and runs the water's ordering Line once. */
const restoreAndOrderFx = Effect.fn(function* (
	fixture: Effect.Success<ReturnType<typeof setupFx>>,
	items: (item: z.infer<typeof StateItemSchema>) => z.infer<typeof StateItemSchema>,
	reversed = false,
) {
	const edited = fixture.initial.state.items.map(items);
	const initial = {
		...fixture.initial,
		state: {
			...fixture.initial.state,
			items: reversed ? edited.toReversed() : edited,
		},
	};
	const engine = yield* createEngineFixtureFx({
		config: fixture.prepared,
		initial: {
			kind: "restore",
			checkpoint: initial,
		},
	});
	engine.resultFn(engine.startLineFn(fixture.source.id, U.waterLine));
	const before = engine.readCheckpointFn();
	const reply = engine.advanceFn();
	engine.resultFn(reply);
	return {
		initial,
		before,
		reply,
		after: engine.readCheckpointFn(),
	};
});

it.effect(
	"starts the nearest ready producer atomically, survives its orderer's later Remove, and refuses missing materials without intent",
	() =>
		Effect.gen(function* () {
			const fixture = yield* setupFx(configFn(), [
				order,
				{
					type: "remove",
				},
			]);
			fixture.startFn(fixture.near.id, productionUid);
			fixture.startFn(fixture.source.id, U.waterLine);
			const before = fixture.engine.readCheckpointFn();
			fixture.engine.resultFn(fixture.engine.advanceFn());
			const after = fixture.engine.readCheckpointFn();
			// The far forge's Job starts this step and is not charged again by its orderer's Remove.
			expect(after.state.jobs).toMatchObject([
				{
					ownerItemId: fixture.near.id,
					productionUid,
					remainingMs: 400,
				},
				{
					ownerItemId: fixture.far.id,
					productionUid,
					remainingMs: 500,
				},
			]);
			expect(after.state.items.some(({ id }) => id === fixture.source.id)).toBe(false);
			expect(after.identityCursor).toBe(before.identityCursor + 1);
			expect(coinsFn(after, fixture.far.id)).toBe(5);
			expect(after.state.items.find(({ id }) => id === fixture.ticket.id)).toEqual(
				fixture.ticket,
			);
			const missing = yield* setupFx(
				configFn({
					material: true,
				}),
				[
					order,
				],
			);
			missing.startFn(missing.source.id, U.waterLine);
			missing.engine.resultFn(missing.engine.advanceFn());
			const refused = missing.engine.readCheckpointFn();
			expect(refused.state.jobs).toMatchObject([
				{
					ownerItemId: missing.source.id,
					remainingMs: 0,
				},
			]);
			expect(refused.state.items).toEqual(missing.initial.state.items);
		}),
);
it.effect(
	"rolls ticket consumption and provisional orders back when everyone refuses or a later sibling blocks",
	() =>
		Effect.gen(function* () {
			const fixture = yield* setupFx(configFn(), [
				order,
				order,
				order,
			]);
			fixture.startFn(fixture.source.id, U.waterLine);
			const before = fixture.engine.readCheckpointFn();
			const reply = fixture.engine.advanceFn();
			fixture.engine.resultFn(reply);
			expect(reply.events).toEqual([]);
			const after = fixture.engine.readCheckpointFn();
			expect(after.state.items).toEqual(before.state.items);
			expect(after.state.jobs).toEqual(before.state.jobs);
			expect(after.state.jobs).toMatchObject([
				{
					ownerItemId: fixture.source.id,
					remainingMs: 0,
				},
			]);
			expect(after.identityCursor).toBeGreaterThan(before.identityCursor);
		}),
);
it.effect(
	"repeats conditional Interval Orders, persists paid Jobs, and credits time only in later steps",
	() =>
		Effect.gen(function* () {
			const fixture = yield* setupFx(configFn());
			const reply = fixture.engine.advanceFn();
			fixture.engine.resultFn(reply);
			const accepted = fixture.engine.readCheckpointFn();
			expect(accepted.state.jobs).toMatchObject([
				{
					ownerItemId: fixture.near.id,
					productionUid,
					durationMs: 500,
					remainingMs: 500,
				},
			]);
			expect(accepted.state.items.find(({ id }) => id === fixture.ticket.id)).toEqual(
				fixture.ticket,
			);
			expect(
				eventsFn(reply.events).filter(({ type }) => type === "job:started"),
			).toHaveLength(1);
			const restored = yield* createEngineFixtureFx({
				config: fixture.prepared,
				initial: {
					kind: "restore",
					checkpoint: accepted,
				},
			});
			expect(restored.readCheckpointFn()).toEqual(accepted);
			restored.resultFn(restored.advanceFn());
			expect(restored.readCheckpointFn().state.jobs).toMatchObject([
				{
					ownerItemId: fixture.near.id,
					productionUid,
					durationMs: 500,
					remainingMs: 400,
				},
				{
					ownerItemId: fixture.far.id,
					productionUid,
					durationMs: 500,
					remainingMs: 500,
				},
			]);
			restored.resultFn(restored.advanceFn());
			const next = restored.readCheckpointFn();
			expect(next.state.jobs).toHaveLength(2);
			expect(coinsFn(next, fixture.near.id)).toBe(5);
		}),
);

it.effect(
	"uses Chebyshev ties and reach, skips absent Counter candidates and rejects invalid recipes",
	() =>
		Effect.gen(function* () {
			for (const variant of [
				"diagonal",
				"tie",
				"reach",
				"absent",
			] as const) {
				const fixture = yield* setupFx(
					configFn({
						height: 3,
					}),
					[
						variant === "reach"
							? {
									...order,
									target: {
										type: "query",
										itemUid: U.forge,
										distance: "close",
									},
								}
							: order,
					],
				);
				const { after } = yield* restoreAndOrderFx(
					fixture,
					(item) => {
						if (item.id === fixture.near.id)
							return variant === "absent"
								? {
										...item,
										counters: {},
									}
								: atFn(item, 2, 2);
						if (item.id === fixture.far.id && variant !== "absent")
							return atFn(item, variant === "tie" ? 2 : 3, 0);
						return item;
					},
					true,
				);
				expect(after.state.jobs).toMatchObject([
					variant === "reach"
						? {
								ownerItemId: fixture.source.id,
								remainingMs: 0,
							}
						: {
								ownerItemId:
									variant === "diagonal" ? fixture.near.id : fixture.far.id,
								productionUid,
								remainingMs: 500,
							},
				]);
			}
			const invalid = yield* setupFx(configFn(), [
				{
					...order,
					productionUid: U.line,
				},
			]);
			invalid.startFn(invalid.source.id, U.waterLine);
			const before = invalid.engine.readCheckpointFn();
			expect(invalid.engine.advanceFn().outcome).toMatchObject({
				kind: "error",
				error: expect.arrayContaining([
					EngineErrorCode.OrderReferenceError,
					[
						Skb3.FailureField.productionUid,
						U.line,
					],
				]),
			});
			expect(invalid.engine.readCheckpointFn().state).toEqual(before.state);
		}),
);
it.effect("does not substitute new or replaced targets after resolution", () =>
	Effect.gen(function* () {
		const config = configFn({
			height: 3,
		});
		config.items[U.water].interactions = [
			{
				uid: 901,
				on: "apply",
				selector: {
					type: "item",
					itemUid: U.forge,
				},
				receiver: {
					type: "sequence",
					outcome: [
						{
							type: "replace",
							itemUid: U.tool,
						},
					],
				},
			},
		];
		const fixture = yield* setupFx(config, [
			{
				type: "move",
			},
			{
				type: "move",
			},
			{
				type: "item",
				subject: "item",
				itemUid: U.forge,
				quantity: {
					min: 1,
					max: 1,
				},
				placement: "drop",
			},
			order,
		]);
		const { initial, before, reply, after } = yield* restoreAndOrderFx(fixture, (item) => {
			if (item.id === fixture.far.id) return atFn(item, 0, 1);
			if (item.id === fixture.ticket.id) return atFn(item, 4, 2);
			return item;
		});
		expect(after.state.items).toEqual(initial.state.items);
		expect(after.state.spaces).toEqual(initial.state.spaces);
		expect(after.state.jobs).toMatchObject([
			{
				ownerItemId: fixture.source.id,
				remainingMs: 0,
			},
		]);
		expect(reply.events).toEqual([]);
		expect(after.identityCursor).toBeGreaterThan(before.identityCursor);
	}),
);
