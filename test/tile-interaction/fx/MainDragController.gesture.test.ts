import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { flushMicrotasks, item, mountController, pointer } from "./MainDragController.test/fixture";

describe("main drag Worker gesture", () => {
	it("admits interactive Items only, begins after threshold and cancels exactly that gesture on retirement", async () => {
		const mounted = mountController();
		mounted.actor.interactive = false;
		mounted.actor.opacity = 0;
		mounted.setOccupant(mounted.actor.item);
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("pointerup", pointer(10, 20));
		await flushMicrotasks();
		expect(mounted.onActivate).not.toHaveBeenCalled();
		expect(mounted.requests).toEqual([]);
		mounted.actor.interactive = true;
		mounted.actor.opacity = 1;
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		expect(mounted.requests).toEqual([]);
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(mounted.requests[0]).toEqual({
			op: "interaction.start",
			payload: {
				interactionId: 1,
				origin: {
					kind: "board",
					boardEpoch: 1,
				},
				source: {
					itemId: item.id,
					itemUid: item.itemUid,
					location: item.location,
				},
			},
		});
		Effect.runSync(mounted.controller.closeFx);
		Effect.runSync(mounted.controller.closeFx);
		await flushMicrotasks();
		expect(mounted.requests.filter(({ op }) => op === "interaction.cancel")).toEqual([
			{
				op: "interaction.cancel",
				payload: {
					interactionId: 1,
				},
			},
		]);
		expect(mounted.removeCanvasListener).toHaveBeenCalledWith(
			"pointermove",
			expect.any(Function),
		);
		expect(mounted.actor.onPointerDownFn).toBeNull();
	});

	it("sends final target explicitly while same-identity metadata refresh stays inside Worker", async () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		mounted.canonicalItems.set(item.id, {
			...item,
			artworkScale: 0.9,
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
		expect(mounted.requests.filter(({ op }) => op === "interaction.execute")).toEqual([
			{
				op: "interaction.execute",
				payload: {
					kind: "active",
					interactionId: 1,
					target,
				},
			},
		]);
		expect(mounted.requests.filter(({ op }) => op === "interaction.start")).toHaveLength(1);
		Effect.runSync(mounted.controller.closeFx);
	});
});
