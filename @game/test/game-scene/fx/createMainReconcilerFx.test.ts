// @vitest-environment jsdom
import { Cause, Effect, Exit } from "effect";
import { describe, expect, it, vi } from "vitest";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { updateActorProgressFx } from "~/tile-rendering/fx/updateActorProgressFx";
import {
	boardLocation,
	createActor,
	createItem,
	createReconcilerHarness,
	projectionProbeState as projectionState,
	transition,
	updateTileActorMock,
} from "./createMainReconcilerFx.test/fixture";
const ActorIds = {
	traveler: 10027,
	existing: 10030,
	progress: 10031,
};

const SurfaceIds = {
	home: 9001,
	remote: 9002,
};

describe("main reconciliation / snapshot ownership", () => {
	it("retires a transported identity before placing it in another Space", () => {
		const previous = createItem(ActorIds.traveler, boardLocation);
		const destination = createItem(previous.id, {
			...boardLocation,
			space: SurfaceIds.remote,
		});
		const sourceActor = createActor(previous);
		const harness = createReconcilerHarness({
			actor: sourceActor,
			pose: {
				size: 80,
				x: 420,
				y: 340,
			},
		});
		projectionState.main = [
			destination,
		];

		Effect.runSync(harness.reconciler.boardArriveFx(transition(2)));

		const destinationActor = harness.actors.get(previous.id);
		expect(destinationActor).toBeDefined();
		expect(destinationActor).not.toBe(sourceActor);
		expect(sourceActor.closed).toBe(true);
		expect(harness.detached).toEqual([
			sourceActor,
		]);
		expect(destinationActor?.container.parent).toBe(harness.layer);
		expect(destinationActor?.container.position).toMatchObject({
			x: 420,
			y: 340,
		});
	});
	it("rolls back an unpublished actor after progress Canvas failure and retains every cleanup cause", () => {
		const existing = createActor(createItem(ActorIds.existing, boardLocation));
		const item = createItem(
			ActorIds.progress,
			{
				...boardLocation,
				position: {
					x: 1,
					y: 0,
				},
			},
			{
				jobProgress: {
					remainingMs: 500,
					durationMs: 1_000,
				},
			},
		);
		const harness = createReconcilerHarness({
			actor: existing,
		});
		const created: TileActor[] = [];
		const releaseTextures = vi.fn();
		const cancelReady = vi.fn();
		const disposeProgress = vi.fn();
		const disposeMaterial = vi.fn();
		const detachDefect = new Error("detach failed");
		const geometryDefect = new Error("progress disposal failed");
		const canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
		harness.drag.attachActorFx = (actor) =>
			Effect.sync(() => {
				created.push(actor);
				vi.spyOn(actor.currentVisual, "releaseTexturesFn").mockImplementation(
					releaseTextures,
				);
				actor.currentVisual.readyListeners.add({
					onReadyFn: vi.fn(),
					onCancelFn: cancelReady,
				});
				actor.progressBar.geometry.addEventListener("dispose", () => {
					disposeProgress();
					throw geometryDefect;
				});
				actor.progressBar.material.addEventListener("dispose", disposeMaterial);
				// The provisional actor reaches the actual progress failure; ordinary faces stay mocked.
				updateTileActorMock.mockImplementationOnce(updateActorProgressFx);
			});
		const detachFx = harness.drag.detachActorFx;
		harness.drag.detachActorFx = (actor) =>
			detachFx(actor).pipe(Effect.andThen(Effect.die(detachDefect)));
		projectionState.main = [
			existing.item,
			item,
		];
		const result = Effect.runSyncExit(harness.reconciler.hydrateFx(transition(2)));
		expect(Exit.isFailure(result)).toBe(true);
		if (!Exit.isFailure(result)) throw new Error("Expected progress Canvas failure.");
		expect(result.cause.reasons.filter(Cause.isDieReason).map(({ defect }) => defect)).toEqual([
			expect.objectContaining({
				message: "Progress canvas is unavailable.",
			}),
			detachDefect,
			geometryDefect,
		]);
		const actor = created[0];
		if (actor === undefined) throw new Error("Missing provisional actor.");
		expect(canvas).toHaveBeenCalledOnce();
		expect(harness.actors.get(item.id)).toBeUndefined();
		expect(harness.actors.get(existing.item.id)).toBe(existing);
		expect(existing.closed).toBe(false);
		expect(actor.container.parent).toBeNull();
		expect(actor.closed).toBe(true);
		expect(actor.currentVisual.textureState).toBe("destroyed");
		expect(harness.detached).toContain(actor);
		expect(harness.canceledActors).toContain(actor);
		expect(cancelReady).toHaveBeenCalledOnce();
		expect(releaseTextures).toHaveBeenCalledOnce();
		expect(disposeProgress).toHaveBeenCalledOnce();
		expect(disposeMaterial).toHaveBeenCalledOnce();
		Effect.runSync(harness.reconciler.closeFx);
	});
});
