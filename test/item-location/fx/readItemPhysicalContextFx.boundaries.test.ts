import { Cause, Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { ItemPhysicalContextFx } from "~/item-location/context/ItemPhysicalContextFx";
import { createItemPhysicalContextReaderFx } from "~/item-location/fx/createItemPhysicalContextReaderFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import {
	boardFn,
	inputFn,
	itemFn,
	jobFn,
	malformedCaseFn,
	ownerDefinition,
	runtimeFn,
} from "~test/item-query/fx/queryFx.snapshot.test/fixture";

describe.each([
	false,
	true,
])("physical ancestry failure boundaries (prepared=%s)", (prepared) => {
	const createReaderFx = (runtime: RuntimeSchema.Type) =>
		Effect.gen(function* () {
			if (!prepared) return yield* createItemPhysicalContextReaderFx(runtime);
			const index = yield* createRuntimeItemIndexFx();
			index.readPopulationFn(runtime.items);
			return yield* createItemPhysicalContextReaderFx(runtime).pipe(
				Effect.provideService(RuntimeItemIndexFx, index),
			);
		});
	it("keeps missing owners as typed rejection for single and snapshot readers", () => {
		const { child, runtime, error } = malformedCaseFn("missing-owner");
		const jobChild = itemFn("job-child", {
			scope: "reserved",
			jobId: "owning-job",
			inputIndex: 0,
		});
		const cases = [
			{
				child,
				runtime,
			},
			{
				child: jobChild,
				runtime: runtimeFn(
					[
						jobChild,
					],
					[
						jobFn("owning-job", "absent"),
					],
				),
			},
		];
		for (const { child, runtime } of cases) {
			const reader = Effect.runSync(createReaderFx(runtime));
			expect(
				Effect.runSync(
					Effect.flip(
						readItemPhysicalContextFx({
							item: child,
							runtime,
						}).pipe(Effect.provideService(ItemPhysicalContextFx, reader)),
					),
				),
			).toMatchObject(error);
			expect(Effect.runSync(Effect.flip(reader.readFx(child)))).toMatchObject(error);
		}
	});

	it.each([
		"missing-job",
		"cycle",
	] as const)("keeps %s as a defect with exact current/original identity", (kind) => {
		const { child, runtime, error } = malformedCaseFn(kind);
		const reader = Effect.runSync(createReaderFx(runtime));
		for (const effect of [
			readItemPhysicalContextFx({
				item: child,
				runtime,
			}).pipe(Effect.provideService(ItemPhysicalContextFx, reader)),
			reader.readFx(child),
		]) {
			const exit = Effect.runSync(Effect.exit(effect));
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(Cause.hasDies(exit.cause)).toBe(true);
				expect(Cause.squash(exit.cause)).toMatchObject(error);
			}
		}
	});

	it("retains Delivery physical origins through a buffered child", () => {
		const origin = boardFn(2);
		const delivery = itemFn(
			"delivery",
			{
				scope: "delivery",
				phase: "returning",
				generation: 1,
				remainingDurationMs: 10,
				origin,
				returnFrom: boardFn(3),
			},
			ownerDefinition,
		);
		if (delivery.location.scope !== "delivery") throw new Error("Missing Delivery witness");
		const children = [
			itemFn("delivery-child", inputFn(delivery.id)),
		];
		const runtime = runtimeFn([
			...children,
			delivery,
		]);
		const reader = Effect.runSync(createReaderFx(runtime));
		for (const child of children) {
			expect(
				Effect.runSync(
					readItemPhysicalContextFx({
						item: child,
						runtime,
					}).pipe(Effect.provideService(ItemPhysicalContextFx, reader)),
				),
			).toEqual({
				origin,
			});
			expect(Effect.runSync(reader.readFx(child))).toEqual({
				origin,
			});
			const moved = runtimeFn([
				child,
				{
					...delivery,
					location: {
						...delivery.location,
						origin: boardFn(3),
					},
				},
			]);
			expect(
				Effect.runSync(
					readItemPhysicalContextFx({
						item: child,
						runtime: moved,
					}).pipe(Effect.provideService(ItemPhysicalContextFx, reader)),
				),
			).toEqual({
				origin: boardFn(3),
			});
		}
	});
});
