import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { flushMicrotasks, item, mountController, pointer } from "./MainDragController.test/fixture";

describe("main drag Worker gesture", () => {
	it("begins only after threshold and cancels exactly that gesture on retirement", async () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		expect(mounted.requests).toEqual([]);
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(mounted.requests[0]).toEqual({
			op: "drag.begin",
			payload: {
				gestureId: 1,
				boardEpoch: 1,
				source: {
					itemId: item.id,
					revision: item.revision,
					location: item.location,
				},
			},
		});
		Effect.runSync(mounted.controller.closeFx);
		Effect.runSync(mounted.controller.closeFx);
		await flushMicrotasks();
		expect(mounted.requests.filter(({ op }) => op === "drag.cancel")).toEqual([
			{
				op: "drag.cancel",
				payload: {
					gestureId: 1,
				},
			},
		]);
		expect(mounted.stage.container.listenerCount("globalpointermove")).toBe(0);
		expect(mounted.actor.container.listenerCount("pointerdown")).toBe(0);
	});

	it("sends final target explicitly while same-identity revision refresh stays inside Worker", async () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		mounted.canonicalItems.set(item.id, {
			...item,
			revision: "replacement",
		});
		const target = {
			kind: "slot" as const,
			location: {
				...item.location,
				position: {
					x: 3,
					y: 0,
				},
			},
			occupant: null,
		};
		mounted.setCommandTarget(target);
		mounted.stage.emit("pointerup", pointer(45, 20));
		await flushMicrotasks();
		expect(mounted.requests.filter(({ op }) => op === "drag.drop")).toEqual([
			{
				op: "drag.drop",
				payload: {
					gestureId: 1,
					target,
				},
			},
		]);
		expect(mounted.requests.filter(({ op }) => op === "drag.begin")).toHaveLength(1);
		Effect.runSync(mounted.controller.closeFx);
	});
});
