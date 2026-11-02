import { describe, expect, it } from "vitest";

import type { DropItemResult } from "~/item-interaction/type/DropItemResult";

import {
	item,
	flushMicrotasks,
	mountController,
	releaseOrdinaryDrag,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";

describe("main drag controller: commands", () => {
	it("starts a surviving use-interaction source returning before replaying the committed board", async () => {
		const mounted = mountController();
		const source = {
			itemId: item.id,
			previousRevision: item.revision,
			previousLocation: item.location,
			current: {
				itemId: item.id,
				itemUid: item.itemUid,
				revision: item.revision,
				location: item.location,
			},
		};
		const result: DropItemResult = {
			kind: "interaction",
			source,
			target: {
				...source,
				itemId: "runtime:target",
				itemUid: item.itemUid,
				current: {
					...source.current,
					itemId: "runtime:target",
				},
			},
			on: "apply" as const,
			interactionUid: "interaction:test",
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
		expect(mounted.settleOriginGhost).not.toHaveBeenCalled();
		returning.onCompleteFn?.();
		expect(mounted.settleOriginGhost).toHaveBeenCalledOnce();
		expect(mounted.onSettledDrop).toHaveBeenCalledOnce();
		expect(mounted.onRejectedDrop).not.toHaveBeenCalled();
	});
});
