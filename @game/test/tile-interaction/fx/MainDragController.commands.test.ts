import { describe, expect, it } from "vitest";
import type { DropItemResultSchema } from "~/item-interaction/schema/DropItemResultSchema";
import {
	item,
	flushMicrotasks,
	mountController,
	releaseOrdinaryDrag,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";
const ActorIds = {
	target: 10024,
};

const Uids = {
	interactionTest: 1018,
};

const Revisions = {
	before: 20001,
	after: 20002,
};

describe("main drag controller: commands", () => {
	it("starts a surviving use-interaction source returning before replaying the committed board", async () => {
		const mounted = mountController();
		const source = {
			itemId: item.id,
			previousRevision: Revisions.before,
			previousLocation: item.location,
			current: {
				itemId: item.id,
				itemUid: item.itemUid,
				revision: Revisions.after,
				location: item.location,
			},
		};
		const result: DropItemResultSchema.Type = {
			kind: "interaction",
			source,
			target: {
				...source,
				itemId: ActorIds.target,
				itemUid: item.itemUid,
				current: {
					...source.current,
					itemId: ActorIds.target,
				},
			},
			on: "apply" as const,
			interactionUid: Uids.interactionTest,
		};
		mounted.onDrop.mockResolvedValueOnce(result);
		mounted.onSettledDrop.mockImplementationOnce(() => {
			expect(mounted.animations.some((animation) => animation.channel === "pose")).toBe(true);
		});
		releaseOrdinaryDrag(mounted);
		await flushMicrotasks();

		expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
		const returning = mounted.animations.find((animation) => animation.channel === "pose");
		if (returning === undefined) throw new Error("Expected the used item to return.");
		returning.onCompleteFn?.();
		expect(mounted.onSettledDrop).toHaveBeenCalledOnce();
		expect(mounted.onRejectedDrop).not.toHaveBeenCalled();
	});
});
