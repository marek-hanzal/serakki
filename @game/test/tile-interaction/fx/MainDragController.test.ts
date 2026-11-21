import { describe, expect, it } from "vitest";
import {
	item,
	mountController,
	pointer,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";
describe("main drag controller: pointer", () => {
	it("cancels a held drag when its canonical source disappears", () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(mounted.actor.dragging).toBe(true);

		mounted.canonicalItems.delete(item.id);
		mounted.stage.emit("globalpointermove", pointer(40, 20));
		mounted.flushFrame();

		expect(mounted.actor.dragging).toBe(false);
		expect(mounted.releasePointerCapture).toHaveBeenCalledWith(1);
		expect(mounted.onDrop).not.toHaveBeenCalled();
	});

	it("flushes the exact release coordinates before submitting and cancels the stale frame", () => {
		const mounted = mountController();
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.stage.emit("globalpointermove", pointer(55, 20));

		mounted.stage.emit("pointerup", pointer(90, 35));

		expect(mounted.actor.container.position).toMatchObject({
			x: 90,
			y: 35,
		});
		expect(mounted.dropTargetReads.at(-1)).toEqual({
			x: 90,
			y: 35,
		});
		expect(mounted.onDrop).toHaveBeenCalledOnce();
		const targetReadCount = mounted.dropTargetReads.length;
		mounted.flushFrame();
		expect(mounted.dropTargetReads).toHaveLength(targetReadCount);
	});
});
