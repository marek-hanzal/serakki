import { Deferred, Effect } from "effect";
import { describe, expect, it } from "vitest";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import { flushMicrotasks, item, mountController } from "./MainDragController.test/fixture";

const submitFx = (mounted: ReturnType<typeof mountController>, interactionId = 1) =>
	mounted.dropSubmission.submitFx({
		actor: mounted.actor,
		interactionId,
		commandTarget: {
			kind: "slot",
			location: mounted.actor.item.location,
			occupant: null,
		},
		onReturnSettledFn: mounted.settleOriginGhost,
		sourceItem: mounted.actor.item,
	});

describe("drop submission admission", () => {
	it("cancels a released gesture after scene admission closes while a successor remains usable", async () => {
		const old = mountController();
		Effect.runSync(old.dropSubmission.closeFx);
		Effect.runSync(submitFx(old));
		await flushMicrotasks();
		expect(old.onDrop).not.toHaveBeenCalled();
		expect(old.requests).toEqual([
			{
				op: "interaction.cancel",
				payload: {
					interactionId: 1,
				},
			},
		]);
		const next = mountController();
		await next.beginGestureFn(2);
		Effect.runSync(submitFx(next, 2));
		await flushMicrotasks();
		expect(next.onDrop).toHaveBeenCalledOnce();
		expect(next.onSettledDrop).toHaveBeenCalledOnce();
		Effect.runSync(old.controller.closeFx);
		Effect.runSync(next.controller.closeFx);
	});

	it("lets an accepted drop settle after retirement without touching the successor scene", async () => {
		const mounted = mountController();
		await mounted.beginGestureFn(1);
		const result = Effect.runSync(Deferred.make<DropItemResult>());
		mounted.onDrop.mockReturnValueOnce(Effect.runPromise(Deferred.await(result)));
		Effect.runSync(submitFx(mounted));
		expect(mounted.onDrop).toHaveBeenCalledOnce();
		Effect.runSync(mounted.dropSubmission.closeFx);
		Effect.runSync(
			Deferred.succeed(result, {
				kind: "reject",
				itemId: item.id,
				reason: "stale-source",
			}),
		);
		await flushMicrotasks();
		expect(mounted.onSettledDrop).not.toHaveBeenCalled();
		expect(mounted.onRejectedDrop).not.toHaveBeenCalled();
		expect(mounted.settleOriginGhost).not.toHaveBeenCalled();
		Effect.runSync(mounted.controller.closeFx);
	});
});
