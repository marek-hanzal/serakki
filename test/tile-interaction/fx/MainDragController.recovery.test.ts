import { Container } from "pixi.js";
import { describe, expect, it, vi } from "vitest";

import {
	flushMicrotasks,
	mountController,
	pointer,
	releaseOrdinaryDrag,
	samplePoseAnimation,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";

describe("main drag controller: recovery", () => {
	it("freezes the exact command target at release", async () => {
		const first = mountController();
		const releaseTarget = {
			kind: "unsupported" as const,
		};
		first.setCommandTarget(releaseTarget);
		releaseOrdinaryDrag(first);
		first.setCommandTarget({
			kind: "unsupported",
		});
		await flushMicrotasks();

		expect(first.onDrop.mock.calls[0]?.[0].target).toBe(releaseTarget);
		expect(first.onSettledDrop).toHaveBeenCalledOnce();
		expect(first.actor.dragging).toBe(false);
	});

	it("settles a rejected release from its exact pose", async () => {
		const mounted = mountController();
		const canonicalLayer = new Container();
		vi.spyOn(canonicalLayer, "addChild");
		mounted.setActorPose({
			layer: canonicalLayer,
			size: 80,
			x: 10,
			y: 20,
		});
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(45, 20));
		mounted.flushFrame();

		mounted.onDrop.mockResolvedValueOnce({
			kind: "reject",
			itemId: mounted.actor.item.id,
			reason: "invalid-source",
		});
		mounted.stage.emit("pointerup", pointer(45, 20));
		await flushMicrotasks();
		expect(mounted.onRejectedDrop).toHaveBeenCalledOnce();

		const settleAnimation = mounted.animations.at(-1);
		if (settleAnimation === undefined) throw new Error("Expected a settle animation.");

		expect(mounted.transientActorLayer.addChild).toHaveBeenLastCalledWith(
			mounted.actor.container,
		);
		expect(canonicalLayer.addChild).not.toHaveBeenCalled();
		samplePoseAnimation(settleAnimation, 1);
		settleAnimation.onCompleteFn?.();
		expect(mounted.onSettledDrop).toHaveBeenCalledOnce();
		expect(canonicalLayer.addChild).toHaveBeenCalledOnce();
		expect(canonicalLayer.addChild).toHaveBeenCalledWith(mounted.actor.container);
		expect(mounted.actor.container.x).toBe(10);
		expect(mounted.actor.container.y).toBe(20);
		expect(mounted.actor.dragging).toBe(false);
	});

	it("reports an accepted replay failure without misclassifying it as command failure", async () => {
		const mounted = mountController();
		const failure = new Error("replay failed");
		mounted.onSettledDrop.mockImplementationOnce(() => {
			throw failure;
		});
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(45, 20));
		mounted.stage.emit("pointerup", pointer(45, 20));
		await flushMicrotasks();

		expect(mounted.reportCriticalFailureFn).toHaveBeenCalledWith("game-presentation", failure);
		expect(mounted.onDrop).toHaveBeenCalledOnce();
	});
});
