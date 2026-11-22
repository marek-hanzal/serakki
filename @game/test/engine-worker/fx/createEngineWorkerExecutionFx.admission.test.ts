import { Effect, Exit, Fiber } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { createSessionFixtureFx } from "~test/engine-worker/support/createSessionFixtureFx";

describe("C++ execution finite command admission", () => {
	it.effect(
		"permits reentrant close during readiness replay and removes later notifications",
		() =>
			Effect.gen(function* () {
				const { execution, commandFx } = yield* createSessionFixtureFx();
				let notifications = 0;
				const closing = execution.closeFx("discard");
				let disposed: Fiber.Fiber<void, unknown> | undefined;
				const unsubscribe = execution.subscribeFn(() => {
					notifications++;
					disposed ??= Effect.runFork(closing);
				});
				try {
					expect(notifications).toBe(1);
					if (disposed === undefined)
						throw new Error("Close was not started by readiness replay.");
					yield* Fiber.join(disposed);
					expect(
						Exit.isFailure(
							yield* Effect.exit(
								commandFx({
									op: "session.preferences",
									payload: {
										simpleMode: true,
									},
								}),
							),
						),
					).toBe(true);
					expect(notifications).toBe(1);
					expect(execution.readSnapshotFn().fatal).toBeNull();
				} finally {
					unsubscribe();
				}
			}),
	);
	it.effect(
		"keeps the old committed context at admission and publishes the complete next commit before return",
		() =>
			Effect.gen(function* () {
				const { execution, commandFx, inspectFx } = yield* createSessionFixtureFx();
				const before = yield* inspectFx;
				const observed: number[] = [];
				const unsubscribe = execution.subscribeFn(() =>
					observed.push(execution.readSnapshotFn().sequence),
				);
				try {
					yield* commandFx(
						{
							op: "item.spawn",
							payload: {
								itemUid: 2,
							},
						},
						() => {
							expect(execution.readSnapshotFn().sequence).toBe(before.sequence);
							expect(observed).toEqual([
								before.sequence,
							]);
							return true;
						},
					);
					const after = yield* inspectFx;
					expect(after.state.items).toHaveLength(before.state.items.length + 1);
					expect(observed).toEqual([
						before.sequence,
						after.sequence,
					]);
				} finally {
					unsubscribe();
				}
			}),
	);
	it.effect("preserves an expected domain refusal without publishing a checkpoint change", () =>
		Effect.gen(function* () {
			const { commandFx, inspectFx } = yield* createSessionFixtureFx();
			const before = yield* inspectFx;
			const exit = yield* Effect.exit(
				commandFx({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: 999,
						productionUid: 1,
					},
				}),
			);
			expect(Exit.isFailure(exit)).toBe(true);
			if (Exit.isFailure(exit)) {
				expect(exit.cause.reasons).toHaveLength(1);
				const reason = exit.cause.reasons[0];
				expect(reason?._tag).toBe("Fail");
				if (reason?._tag === "Fail")
					expect(reason.error).toMatchObject({
						code: "owner-unavailable",
						itemId: 999,
						domainTag: "ItemNotFoundError",
					});
			}
			expect(yield* inspectFx).toEqual(before);
		}),
	);
});
