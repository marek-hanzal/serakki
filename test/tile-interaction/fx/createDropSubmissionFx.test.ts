import { Deferred, Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import type { ItemMovementHold } from "~/item-interaction/type/ItemMovementHold";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import type { DragMovementHold } from "~/tile-interaction/fx/createDragMovementHoldFx";
import { flushMicrotasks, item, mountController } from "./MainDragController.test/fixture";

const createHoldFx = Effect.gen(function* () {
	const acquired = yield* Deferred.make<ItemMovementHold | null>();
	const released = vi.fn();
	const readyFx = Deferred.await(acquired);
	const releaseFx = yield* Effect.cached(readyFx.pipe(Effect.andThen(Effect.sync(released))));
	return {
		acquired,
		released,
		readyFx,
		releaseFx,
	};
});

const submitFx = (mounted: ReturnType<typeof mountController>, movementHold: DragMovementHold) =>
	mounted.dropSubmission.submitFx({
		actor: mounted.actor,
		commandTarget: {
			kind: "unsupported",
		},
		movementHold,
		onReturnSettledFn: mounted.settleOriginGhost,
		sourceItem: mounted.actor.item,
	});

describe("drop submission admission", () => {
	it("joins the late hold without submitting after close while a successor surface remains usable", async () => {
		const old = mountController();
		const hold = Effect.runSync(createHoldFx);
		Effect.runSync(submitFx(old, hold));
		expect(old.onDrop).not.toHaveBeenCalled();
		Effect.runSync(old.dropSubmission.closeFx);
		const next = mountController();
		const cleanup = Effect.runPromise(hold.releaseFx);
		expect(hold.released).not.toHaveBeenCalled();
		Effect.runSync(
			Deferred.succeed(hold.acquired, {
				itemId: item.id,
				holdId: "old-hold",
			}),
		);
		await cleanup;
		await flushMicrotasks();
		expect(old.onDrop).not.toHaveBeenCalled();
		expect(old.onSettledDrop).not.toHaveBeenCalled();
		expect(old.onRejectedDrop).not.toHaveBeenCalled();
		expect(old.settleOriginGhost).not.toHaveBeenCalled();
		expect(old.reportCriticalFailureFn).not.toHaveBeenCalled();
		expect(hold.released).toHaveBeenCalledOnce();

		const nextHold = Effect.runSync(createHoldFx);
		Effect.runSync(
			Deferred.succeed(nextHold.acquired, {
				itemId: item.id,
				holdId: "new-hold",
			}),
		);
		Effect.runSync(submitFx(next, nextHold));
		await flushMicrotasks();
		expect(next.onDrop).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				movementHoldId: "new-hold",
			}),
		);
		expect(next.onSettledDrop).toHaveBeenCalledOnce();
		expect(nextHold.released).toHaveBeenCalledOnce();
	});

	it.each([
		"result",
		"failure",
	] as const)(
		"retains an accepted drop's %s settlement and releases its hold after retirement",
		async (kind) => {
			const mounted = mountController();
			const hold = Effect.runSync(createHoldFx);
			const result = Effect.runSync(Deferred.make<DropItemResult, Error>());
			mounted.onDrop.mockReturnValueOnce(Effect.runPromise(Deferred.await(result)));
			Effect.runSync(
				Deferred.succeed(hold.acquired, {
					itemId: item.id,
					holdId: "accepted-hold",
				}),
			);
			Effect.runSync(submitFx(mounted, hold));
			expect(mounted.onDrop).toHaveBeenCalledOnce();
			Effect.runSync(mounted.dropSubmission.closeFx);
			expect(hold.released).not.toHaveBeenCalled();
			if (kind === "result")
				Effect.runSync(
					Deferred.succeed(result, {
						kind: "reject",
						itemId: item.id,
						reason: "stale-source",
					}),
				);
			else Effect.runSync(Deferred.fail(result, new Error("Accepted drop failed")));
			await flushMicrotasks();
			expect(hold.released).toHaveBeenCalledOnce();
			expect(mounted.onDrop).toHaveBeenCalledOnce();
			expect(mounted.onSettledDrop).not.toHaveBeenCalled();
			expect(mounted.onRejectedDrop).not.toHaveBeenCalled();
			expect(mounted.settleOriginGhost).not.toHaveBeenCalled();
			expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
		},
	);

	it("keeps an unavailable hold as a recoverable stale-source rejection on the live surface", async () => {
		const mounted = mountController();
		const hold = Effect.runSync(createHoldFx);
		Effect.runSync(submitFx(mounted, hold));
		Effect.runSync(Deferred.succeed(hold.acquired, null));
		await flushMicrotasks();
		expect(mounted.onDrop).not.toHaveBeenCalled();
		expect(mounted.onRejectedDrop).toHaveBeenCalledOnce();
		expect(mounted.onSettledDrop).toHaveBeenCalledOnce();
		expect(hold.released).toHaveBeenCalledOnce();
		expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
	});
});
