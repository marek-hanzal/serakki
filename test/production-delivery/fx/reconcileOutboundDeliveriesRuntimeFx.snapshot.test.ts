import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { sourceLocation } from "~test/production-input/support/inputRuntimeTestConfig";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { reconcileOutboundDeliveriesRuntimeFx } from "~/production-delivery/fx/reconcileOutboundDeliveriesRuntimeFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { runtimeFn } from "./advanceDeliveriesRuntimeFx.test/fixtures";
import {
	deliveryFn,
	jobFn,
	lineUid,
	otherLineUid,
	producer,
	storedFn,
} from "./reconcileOutboundDeliveriesRuntimeFx.snapshot.test/fixture";

it("keeps runtime-order claim winners while expired stored roots still occupy physical capacity", () => {
	const first = deliveryFn("z:first", 1);
	const second = deliveryFn("a:second", 2);
	const third = deliveryFn("m:third", 3);
	const healthy = storedFn("healthy");
	const expired = storedFn("expired", true);
	const runtime = runtimeFn([
		producer,
		first,
		healthy,
		second,
		expired,
		third,
	]);
	const itemIndex = Effect.runSync(createRuntimeItemIndexFx());
	itemIndex.readPopulationFn(runtime.items);
	let revision = 0;
	const reconciled = Effect.runSync(
		reconcileOutboundDeliveriesRuntimeFx({
			runtime,
		}).pipe(
			Effect.provideService(RuntimeItemIndexFx, itemIndex),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `return:${++revision}`),
			),
		),
	);
	expect(reconciled.items.map(({ id }) => id)).toEqual(runtime.items.map(({ id }) => id));
	for (const index of [
		0,
		1,
		2,
		4,
	])
		expect(reconciled.items[index]).toBe(runtime.items[index]);
	expect(reconciled.items[3]).toMatchObject({
		id: second.id,
		revision: "revision:return:1",
		location: {
			phase: "returning",
			generation: 1,
		},
	});
	expect(reconciled.items[5]).toMatchObject({
		id: third.id,
		revision: "revision:return:2",
		location: {
			phase: "returning",
			generation: 1,
		},
	});
	expect(second.location.phase).toBe("outbound");
	expect(third.revision).toBe(third.id);
	expect(
		Effect.runSync(
			reconcileOutboundDeliveriesRuntimeFx({
				runtime: reconciled,
			}).pipe(Effect.provideService(RuntimeItemIndexFx, itemIndex)),
		),
	).toBe(reconciled);
});

it("rebuilds capacity and exact owner-line job closure for each call despite an unchanged owner identity", () => {
	const first = deliveryFn("first", 1);
	const second = deliveryFn("second", 2);
	const otherOwner = {
		...producer,
		id: "other-owner",
		location: sourceLocation(4),
	};
	const runtime = {
		...runtimeFn([
			producer,
			first,
			otherOwner,
			second,
		]),
		jobs: [
			jobFn(producer.id, otherLineUid),
			jobFn(otherOwner.id, lineUid),
		],
	} satisfies RuntimeSchema.Type;
	const itemIndex = Effect.runSync(createRuntimeItemIndexFx());
	itemIndex.readPopulationFn(runtime.items);
	expect(
		Effect.runSync(
			reconcileOutboundDeliveriesRuntimeFx({
				runtime,
			}).pipe(Effect.provideService(RuntimeItemIndexFx, itemIndex)),
		),
	).toBe(runtime);
	const filled = {
		...runtime,
		items: [
			...runtime.items,
			storedFn("healthy"),
			storedFn("expired", true),
		],
	};
	itemIndex.readPopulationFn(filled.items);
	const withPhysicalInput = Effect.runSync(
		reconcileOutboundDeliveriesRuntimeFx({
			runtime: filled,
		}).pipe(Effect.provideService(RuntimeItemIndexFx, itemIndex)),
	);
	expect(withPhysicalInput.items[0]).toBe(producer);
	expect(withPhysicalInput.items[1]).toBe(first);
	expect(withPhysicalInput.items[3]?.location).toMatchObject({
		phase: "returning",
	});
	const closed = {
		...runtime,
		jobs: [
			jobFn(producer.id, lineUid),
			jobFn(otherOwner.id, lineUid),
		],
	};
	const withActiveJob = Effect.runSync(
		reconcileOutboundDeliveriesRuntimeFx({
			runtime: closed,
		}).pipe(Effect.provideService(RuntimeItemIndexFx, itemIndex)),
	);
	expect(withActiveJob.items[0]).toBe(producer);
	expect(withActiveJob.items[2]).toBe(otherOwner);
	for (const index of [
		1,
		3,
	])
		expect(withActiveJob.items[index]?.location).toMatchObject({
			phase: "returning",
		});
	expect(withActiveJob.jobs).toBe(closed.jobs);
	expect(
		Effect.runSync(
			reconcileOutboundDeliveriesRuntimeFx({
				runtime,
			}).pipe(Effect.provideService(RuntimeItemIndexFx, itemIndex)),
		),
	).toBe(runtime);
});

it("returns multiple claims in runtime order from current owners or exact fallback overrides", () => {
	const movedOwner = {
		...producer,
		location: {
			...producer.location,
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
		},
	};
	const departedOwner = {
		...producer,
		id: "departed-owner",
		location: {
			scope: "input",
			ownerItemId: movedOwner.id,
			executionUid: lineUid,
			inputIndex: 0,
		},
	} satisfies RuntimeItemSchema.Type;
	const moved = deliveryFn("z:moved", 1, 3);
	const departed = deliveryFn("a:departed", 2, 7);
	departed.location.target.ownerItemId = departedOwner.id;
	const missing = deliveryFn("m:missing", 3, 11);
	missing.location.target.ownerItemId = "missing-owner";
	const fallback = deliveryFn("b:fallback", 4, 2);
	fallback.location.target.ownerItemId = "missing-without-override";
	const override = {
		...sourceLocation(0),
		space: readSpaceInstanceIdFn({
			spaceUid: "room-4",
		}),
	};
	const runtime = {
		...runtimeFn([
			movedOwner,
			moved,
			departedOwner,
			departed,
			missing,
			fallback,
		]),
		jobs: [
			jobFn(departedOwner.id, lineUid),
		],
	} satisfies RuntimeSchema.Type;
	let revision = 0;
	const reconciled = Effect.runSync(
		reconcileOutboundDeliveriesRuntimeFx({
			runtime,
			returnExecutionUidsByOwnerItemId: new Map([
				[
					producer.id,
					new Set([
						readItemLineUseUidFn({
							type: "production",
							uid: lineUid,
						}),
					]),
				],
			]),
			returnFromByOwnerItemId: new Map([
				[
					producer.id,
					override,
				],
				[
					departedOwner.id,
					override,
				],
				[
					"missing-owner",
					override,
				],
			]),
		}).pipe(
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `return:${++revision}`),
			),
		),
	);
	expect(reconciled.items.map(({ id }) => id)).toEqual(runtime.items.map(({ id }) => id));
	expect(reconciled.items[0]).toBe(movedOwner);
	expect(reconciled.items[2]).toBe(departedOwner);
	for (const [index, original, returnFrom, durationMs, sequence] of [
		[
			1,
			moved,
			movedOwner.location,
			500,
			1,
		],
		[
			3,
			departed,
			override,
			500,
			2,
		],
		[
			4,
			missing,
			override,
			500,
			3,
		],
		[
			5,
			fallback,
			fallback.location.origin,
			300,
			4,
		],
	] as const) {
		expect(reconciled.items[index]).toEqual({
			...original,
			revision: `revision:return:${sequence}`,
			location: {
				scope: "delivery",
				phase: "returning",
				generation: original.location.generation + 1,
				origin: original.location.origin,
				returnFrom,
				remainingDurationMs: durationMs,
			},
		});
		expect(runtime.items[index]).toBe(original);
		expect(original.location.phase).toBe("outbound");
	}
});

it("keeps sequential owner reads when an outbound identity aliases a Board owner", () => {
	const aliased = deliveryFn(producer.id, 1);
	aliased.location.target.executionUid = readItemLineUseUidFn({
		type: "production",
		uid: "line:missing",
	});
	const later = deliveryFn("later", 2);
	const runtime = runtimeFn([
		producer,
		aliased,
		later,
	]);
	let revision = 0;
	const reconciled = Effect.runSync(
		reconcileOutboundDeliveriesRuntimeFx({
			runtime,
		}).pipe(
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `return:${++revision}`),
			),
		),
	);
	// The first return rewrites both aliased occurrences. The later claim must
	// observe that its Board owner has gone, rather than retain an earlier lookup.
	expect(reconciled.items[0]).toBe(reconciled.items[1]);
	expect(reconciled.items[0]).toMatchObject({
		revision: "revision:return:1",
		location: {
			phase: "returning",
		},
	});
	expect(reconciled.items[2]).toMatchObject({
		id: later.id,
		revision: "revision:return:2",
		location: {
			phase: "returning",
			returnFrom: later.location.origin,
		},
	});
	expect(producer.location.scope).toBe("board");
	expect(aliased.location.phase).toBe("outbound");
	expect(later.location.phase).toBe("outbound");
});
