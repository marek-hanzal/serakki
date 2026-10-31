import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { advanceDeliveriesRuntimeFx } from "~/production-delivery/fx/advanceDeliveriesRuntimeFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import {
	outboundFn,
	owner,
	returningFn,
	runtimeFn,
} from "./advanceDeliveriesRuntimeFx.test/fixtures";

describe("fixed-step delivery advancement", () => {
	it("advances immutable timer-only populations with bounded reads and preserves untouched identities", () => {
		let reads = 0;
		const stationary = {
			...owner,
			location: {
				...owner.location,
				space: readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
			},
		};
		const deliveries = Array.from(
			{
				length: 150,
			},
			(_, index) => returningFn(index),
		);
		const runtime = runtimeFn([
			stationary,
			...deliveries,
		]);
		for (const item of runtime.items) {
			Object.freeze(item.location);
			Object.freeze(item);
		}
		Object.freeze(runtime.items);
		// Follow derived arrays too: otherwise the first replacement would hide all later scans.
		const observeArrayFn = <Value>(values: Value[]): Value[] =>
			new Proxy(values, {
				get(target, key, receiver) {
					if (key === "map")
						return <Output>(
							mapFn: (value: Value, index: number, array: Value[]) => Output,
						) => {
							reads += target.length;
							return observeArrayFn(target.map(mapFn));
						};
					if (key === "filter")
						return (
							filterFn: (value: Value, index: number, array: Value[]) => unknown,
						) => {
							reads += target.length;
							return observeArrayFn(target.filter(filterFn));
						};
					if (typeof key === "string" && /^\d+$/.test(key)) reads++;
					return Reflect.get(target, key, receiver);
				},
			});
		runtime.items = observeArrayFn(runtime.items);
		Object.freeze(runtime);
		const result = Effect.runSync(advanceDeliveriesRuntimeFx(runtime));
		const advancementReads = reads;
		expect(result.events).toEqual([]);
		expect(result.runtime.items[0]).toBe(stationary);
		expect(result.runtime.items.slice(1)).toEqual(
			deliveries.map((item) => ({
				...item,
				location: {
					...item.location,
					remainingDurationMs: 9900,
				},
			})),
		);
		expect(advancementReads).toBeLessThanOrEqual(8 * runtime.items.length);
	});

	it("settles simultaneous outbound contacts and returns in stable ID order without changing array order", () => {
		let revision = 0;
		const returning = {
			...returningFn(3, 0),
			id: "m:returning",
		};
		const z = outboundFn("z:outbound", 2);
		const a = outboundFn("a:outbound", 1, 50);
		const runtime = runtimeFn([
			owner,
			z,
			returning,
			a,
		]);
		const result = Effect.runSync(
			advanceDeliveriesRuntimeFx(runtime).pipe(
				Effect.provideService(
					RuntimeIdentityFx,
					Effect.sync(() => `contact:${++revision}`),
				),
			),
		);
		expect(result.runtime.items.map(({ id }) => id)).toEqual(runtime.items.map(({ id }) => id));
		expect(result.runtime.items[0]).toBe(owner);
		const storedLocation = {
			scope: "input",
			ownerItemId: owner.id,
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "line:workshop:build",
			}),
			inputIndex: 0,
		};
		expect(result.runtime.items.slice(1)).toEqual([
			{
				...z,
				revision: "revision:contact:3",
				location: storedLocation,
			},
			{
				...returning,
				revision: "revision:contact:2",
				location: returning.location.origin,
			},
			{
				...a,
				revision: "revision:contact:1",
				location: storedLocation,
			},
		]);
		expect(runtime.items[1]).toBe(z);
		expect(a.location.remainingDurationMs).toBe(50);
		expect(result.events).toEqual([]);
	});

	it("gives a return created by earlier contact its full travel duration until the next step", () => {
		const a = outboundFn("a:contact", 1);
		const b = outboundFn("b:invalid-target", 2);
		b.location.target.ownerItemId = "removed-owner";
		const first = Effect.runSync(
			advanceDeliveriesRuntimeFx(
				runtimeFn([
					owner,
					b,
					a,
				]),
			),
		);
		expect(first.runtime.items[1]?.location).toEqual({
			scope: "delivery",
			phase: "returning",
			generation: 1,
			origin: b.location.origin,
			returnFrom: b.location.origin,
			remainingDurationMs: 300,
		});
		const second = Effect.runSync(advanceDeliveriesRuntimeFx(first.runtime));
		expect(second.runtime.items[1]?.location).toMatchObject({
			phase: "returning",
			generation: 1,
			remainingDurationMs: 200,
		});
		expect(second.runtime.items[2]).toBe(first.runtime.items[2]);
	});
});
