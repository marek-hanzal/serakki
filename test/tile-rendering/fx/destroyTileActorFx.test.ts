import { Cause, Effect, Exit } from "effect";
import { describe, expect, it, vi } from "vitest";

import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import {
	createDragActor,
	createItem,
	item,
} from "~test/tile-interaction/fx/MainDragController.test/actors";

const createVisual = () => {
	const visual = createDragActor(item).currentVisual;
	visual.textureGeneration = 4;
	visual.textureState = "loading";
	const destroy = vi.spyOn(visual.container, "destroy");
	return {
		destroy,
		visual,
	};
};

describe("tile actor destruction", () => {
	it("preserves native texture and filter failures while retiring remaining visuals and the actor", () => {
		const actor = createDragActor(item);
		const first = actor.currentVisual;
		const pending = createVisual();
		actor.pendingVisual = pending.visual;
		actor.visuals.add(pending.visual);
		const textureFailure = new Error("native texture release failed");
		const filterFailure = new Error("native filter destruction failed");
		vi.spyOn(first, "releaseTexturesFn").mockImplementation(() => {
			throw textureFailure;
		});
		vi.spyOn(first.unitsFadeFilter, "destroy").mockImplementation(() => {
			throw filterFailure;
		});
		const result = Effect.runSyncExit(destroyTileActorFx(actor));
		expect(Exit.isFailure(result)).toBe(true);
		if (Exit.isFailure(result)) {
			const defects = result.cause.reasons.filter(Cause.isDieReason);
			expect(defects).toHaveLength(2);
			expect(defects[0]?.defect).toBe(textureFailure);
			expect(defects[1]?.defect).toBe(filterFailure);
		}
		expect(first.textureState).toBe("destroyed");
		expect(first.container.destroyed).toBe(true);
		expect(pending.visual.textureState).toBe("destroyed");
		expect(pending.destroy).toHaveBeenCalledOnce();
		expect(actor.container.destroyed).toBe(true);
		expect(actor.pendingVisual).toBeNull();
		expect(actor.visuals.size).toBe(0);
	});

	it("cancels every visual revision and destroys one physical actor exactly once", () => {
		const current = createVisual();
		const pending = createVisual();
		const cancelCurrent = vi.fn();
		const cancelPending = vi.fn();
		current.visual.readyListeners.add({
			onCancelFn: cancelCurrent,
			onReadyFn: vi.fn(),
		});
		pending.visual.readyListeners.add({
			onCancelFn: cancelPending,
			onReadyFn: vi.fn(),
		});
		const actor = createDragActor(createItem("runtime:tile", 0));
		const destroy = vi.spyOn(actor.container, "destroy");
		actor.currentVisual = current.visual;
		actor.pendingVisual = pending.visual;
		actor.visuals.clear();
		actor.visuals.add(current.visual);
		actor.visuals.add(pending.visual);
		actor.visualTransitionGeneration = 7;

		Effect.runSync(destroyTileActorFx(actor));
		Effect.runSync(destroyTileActorFx(actor));

		expect(actor.visualTransitionGeneration).toBe(8);
		expect(actor.visuals.size).toBe(0);
		expect(actor.pendingVisual).toBeNull();
		expect(current.visual.textureState).toBe("destroyed");
		expect(pending.visual.textureState).toBe("destroyed");
		expect(current.visual.textureGeneration).toBe(5);
		expect(pending.visual.textureGeneration).toBe(5);
		expect(cancelCurrent).toHaveBeenCalledOnce();
		expect(cancelPending).toHaveBeenCalledOnce();
		expect(current.destroy).toHaveBeenCalledExactlyOnceWith({
			children: true,
		});
		expect(pending.destroy).toHaveBeenCalledExactlyOnceWith({
			children: true,
		});
		expect(destroy).toHaveBeenCalledExactlyOnceWith({
			children: true,
		});
	});

	it("makes late visual readiness completion a no-op after actor destruction", () => {
		const { visual } = createVisual();
		const ready = vi.fn();
		visual.readyListeners.add({
			onReadyFn: ready,
		});
		const actor = createDragActor(item);
		actor.currentVisual = visual;
		actor.visuals.clear();
		actor.visuals.add(visual);
		const staleGeneration = visual.textureGeneration;

		Effect.runSync(destroyTileActorFx(actor));
		Effect.runSync(
			runVisualReadinessFx({
				generation: staleGeneration,
				kind: "complete",
				visual,
			}),
		);

		expect(ready).not.toHaveBeenCalled();
		expect(visual.textureState).toBe("destroyed");
		expect(actor.container.destroyed).toBe(true);
	});

	it("retains a released exit actor until store teardown cancels its visual readiness", () => {
		const { visual } = createVisual();
		const ready = vi.fn();
		const canceled = vi.fn();
		visual.readyListeners.add({
			onCancelFn: canceled,
			onReadyFn: ready,
		});
		const actor = createDragActor(createItem("runtime:exiting", 0));
		const actorContainer = actor.container;
		vi.spyOn(actorContainer, "off");
		const onPointerDown = vi.fn();
		actor.currentVisual = visual;
		actor.visuals.clear();
		actor.visuals.add(visual);
		actor.onPointerDownFn = onPointerDown;
		const store = Effect.runSync(createMainActorStoreFx());
		const staleGeneration = visual.textureGeneration;

		Effect.runSync(store.setActorFx(actor));
		expect(Effect.runSync(store.releaseActorFx(actor.item.id))).toBe(actor);
		expect(store.actors.has(actor.item.id)).toBe(false);
		expect(actorContainer.off).toHaveBeenCalledExactlyOnceWith("pointerdown", onPointerDown);
		expect(actor.onPointerDownFn).toBeNull();
		expect(actorContainer.eventMode).toBe("none");
		Effect.runSync(store.closeFx);
		Effect.runSync(
			runVisualReadinessFx({
				generation: staleGeneration,
				kind: "complete",
				visual,
			}),
		);

		expect(canceled).toHaveBeenCalledOnce();
		expect(ready).not.toHaveBeenCalled();
		expect(visual.textureState).toBe("destroyed");
		expect(actor.container.destroyed).toBe(true);
	});
});
