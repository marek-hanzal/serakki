import { Cause, Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";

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

describe("physical ancestry failure boundaries", () => {
	it("keeps missing owners as typed rejection for single and snapshot readers", () => {
		const { child, runtime, error } = malformedCaseFn("missing-owner");
		const jobChild = itemFn("job-child", {
			scope: "job",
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
			const reader = Effect.runSync(createItemPhysicalContextReaderFx(runtime));
			expect(
				Effect.runSync(
					Effect.flip(
						readItemPhysicalContextFx({
							item: child,
							runtime,
						}),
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
		const reader = Effect.runSync(createItemPhysicalContextReaderFx(runtime));
		for (const effect of [
			readItemPhysicalContextFx({
				item: child,
				runtime,
			}),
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

	it("checks seen identity before a cached Board root when a malformed child duplicates its ID", () => {
		const root = itemFn("duplicate", boardFn(1), ownerDefinition);
		const child = itemFn("duplicate", inputFn("duplicate"));
		const runtime = runtimeFn([
			root,
			child,
		]);
		const reader = Effect.runSync(createItemPhysicalContextReaderFx(runtime));
		expect(Effect.runSync(reader.readFx(root))).toEqual({
			origin: root.location,
		});
		for (const effect of [
			readItemPhysicalContextFx({
				item: child,
				runtime,
			}),
			reader.readFx(child),
		]) {
			const exit = Effect.runSync(Effect.exit(effect));
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit))
				expect(Cause.squash(exit.cause)).toMatchObject({
					message: "Item duplicate has cyclic ownership.",
				});
		}
	});

	it("retains Delivery and Terminal physical origins through a buffered child", () => {
		const origin = boardFn(2);
		const terminal = itemFn(
			"terminal",
			{
				scope: "terminal",
				origin,
			},
			ownerDefinition,
		);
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
		const children = [
			itemFn("terminal-child", inputFn(terminal.id)),
			itemFn("delivery-child", inputFn(delivery.id)),
		];
		const runtime = runtimeFn([
			...children,
			terminal,
			delivery,
		]);
		const reader = Effect.runSync(createItemPhysicalContextReaderFx(runtime));
		for (const child of children) {
			expect(
				Effect.runSync(
					readItemPhysicalContextFx({
						item: child,
						runtime,
					}),
				),
			).toEqual({
				origin,
			});
			expect(Effect.runSync(reader.readFx(child))).toEqual({
				origin,
			});
		}
	});
});
