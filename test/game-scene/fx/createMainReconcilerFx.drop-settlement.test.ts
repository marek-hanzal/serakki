import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import { createDropSubmissionFx } from "~/tile-interaction/fx/createDropSubmissionFx";
import {
	boardLocation,
	createActor,
	createItem,
	createReconcilerHarness,
	projectionProbeState,
	transition,
} from "./createMainReconcilerFx.test/fixture";

describe("main reconciliation / drop settlement", () => {
	it.each([
		[
			"removed",
			"reject",
		],
		[
			"removed",
			"move",
		],
		[
			"replaced",
			"reject",
		],
		[
			"replaced",
			"move",
		],
	] as const)(
		"does not reclaim a %s source after late %s settlement",
		async (retirement, resultKind) => {
			const source = createItem("runtime:expired-source", boardLocation);
			const actor = createActor(source);
			const harness = createReconcilerHarness({
				actor,
			});
			projectionProbeState.main = [
				source,
			];
			Effect.runSync(harness.reconciler.hydrateFx(transition(0)));
			let resolveDrop!: (result: DropItemResult) => void;
			const drop = new Promise<DropItemResult>((resolve) => {
				resolveDrop = resolve;
			});
			const reportCriticalFailureFn = vi.fn();
			const onReturnSettledFn = vi.fn();
			const onSettledDropFn = vi.fn();
			const onRejectedDropFn = vi.fn();
			const submission = Effect.runSync(
				createDropSubmissionFx({
					dropPresentation: harness.dropPresentation,
					cursorGrab: {
						finishFx: () => Effect.void,
						startFx: () => Effect.void,
						closeFx: Effect.void,
					},
					game: {
						reportCriticalFailureFn,
						runFx: vi.fn().mockReturnValue(Effect.promise(() => drop)),
					},
					onSettledDropFn,
					onRejectedDropFn,
					surface: harness.surface,
				}).pipe(
					Effect.provideService(MainActorStore, harness.store),
					Effect.provideService(ActorAnimator, harness.animator),
				),
			);
			actor.dragging = true;
			const destination = {
				...boardLocation,
				position: {
					x: 1,
					y: 0,
				},
			};
			Effect.runSync(
				submission.submitFx({
					actor,
					commandTarget: {
						kind: "slot",
						location: destination,
						occupant: null,
					},
					onReturnSettledFn,
					sourceItem: source,
				}),
			);
			if (retirement === "replaced") {
				Effect.runSync(harness.reconciler.boardArriveFx(transition(1)));
			} else {
				projectionProbeState.main = [];
				Effect.runSync(harness.reconciler.reconcileFx(transition(1)));
			}
			const replacement = harness.actors.get(source.id);
			if (retirement === "replaced") {
				expect(replacement).toBeDefined();
				expect(replacement).not.toBe(actor);
				expect(actor.container.destroyed).toBe(true);
				if (replacement !== undefined) {
					replacement.dragging = true;
					replacement.container.zIndex = 43;
					replacement.container.cursor = "grabbing";
					replacement.container.position.set(311, 127);
				}
			} else {
				expect(replacement).toBeUndefined();
				expect(harness.disappears).toHaveLength(1);
				expect(actor.container.destroyed).toBe(false);
			}
			expect(harness.canonicalItems.has(source.id)).toBe(retirement === "replaced");
			const detached = [
				...harness.detached,
			];
			const animations = harness.animations.length;

			resolveDrop(
				resultKind === "reject"
					? {
							kind: "reject",
							reason: "stale-source",
							itemId: source.id,
						}
					: {
							kind: "move",
							itemId: source.id,
							revision: source.revision,
							previousLocation: boardLocation,
							location: destination,
						},
			);
			await drop;
			for (let index = 0; index < 12; index += 1) await Promise.resolve();

			expect(Effect.runSync(harness.dropPresentation.isPendingActorFx(source.id))).toBe(
				false,
			);
			expect(harness.actors.get(source.id)).toBe(replacement);
			expect(harness.detached).toEqual(detached);
			expect(harness.animations).toHaveLength(animations);
			expect(onReturnSettledFn).toHaveBeenCalledTimes(resultKind === "reject" ? 1 : 0);
			expect(onRejectedDropFn).toHaveBeenCalledTimes(resultKind === "reject" ? 1 : 0);
			expect(onSettledDropFn).toHaveBeenCalledOnce();
			expect(reportCriticalFailureFn).not.toHaveBeenCalled();
			if (replacement !== undefined) {
				expect(replacement.dragging).toBe(true);
				expect(replacement.container.zIndex).toBe(43);
				expect(replacement.container.cursor).toBe("grabbing");
				expect(replacement.container.position).toMatchObject({
					x: 311,
					y: 127,
				});
			}
			harness.disappears[0]?.onCompleteFn?.();
			expect(actor.container.destroyed).toBe(true);
			Effect.runSync(submission.closeFx);
			Effect.runSync(harness.reconciler.closeFx);
		},
	);
});
