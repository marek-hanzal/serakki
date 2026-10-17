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
		"removed",
		"frozen",
	] as const)("does not reclaim a %s source while its drop was pending", async (retirement) => {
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
				},
				onSettledDropFn: () => {
					if (retirement === "removed")
						Effect.runSync(harness.reconciler.reconcileFx(transition(1)));
				},
				onDropFn: () => drop,
				surface: {
					...harness.surface,
					renderDropFeedbackFx: () => Effect.void,
				},
			}).pipe(
				Effect.provideService(MainActorStore, harness.store),
				Effect.provideService(ActorAnimator, harness.animator),
			),
		);
		actor.dragging = true;
		Effect.runSync(
			submission.submitFx({
				actor,
				commandTarget: {
					kind: "slot",
					location: {
						...boardLocation,
						position: {
							x: 1,
							y: 0,
						},
					},
					occupant: null,
				},
				onReturnSettledFn,
				sourceItem: source,
			}),
		);
		if (retirement === "frozen") Effect.runSync(harness.reconciler.freezeFx);
		else {
			projectionProbeState.main = [];
			Effect.runSync(harness.reconciler.reconcileFx(transition(1)));
		}
		expect(harness.actors.has(source.id)).toBe(false);
		expect(harness.canonicalItems.has(source.id)).toBe(retirement === "frozen");
		expect(harness.disappears).toHaveLength(retirement === "removed" ? 1 : 0);
		expect(actor.container.destroyed).toBe(false);
		expect(harness.detached).toEqual(
			retirement === "removed"
				? [
						actor,
					]
				: [],
		);
		const detached = [
			...harness.detached,
		];
		const animations = harness.animations.length;

		resolveDrop({
			kind: "reject",
			reason: "stale-source",
			itemId: source.id,
		});
		await drop;

		expect(Effect.runSync(harness.dropPresentation.isPendingActorFx(source.id))).toBe(false);
		expect(harness.actors.has(source.id)).toBe(false);
		expect(harness.detached).toEqual(detached);
		expect(harness.animations).toHaveLength(animations);
		expect(onReturnSettledFn).toHaveBeenCalledOnce();
		expect(reportCriticalFailureFn).not.toHaveBeenCalled();
		harness.disappears[0]?.onCompleteFn?.();
		if (retirement === "frozen")
			Effect.runSync(harness.reconciler.boardArriveFx(transition(2)));
		expect(actor.container.destroyed).toBe(true);
		Effect.runSync(submission.closeFx);
		Effect.runSync(harness.reconciler.closeFx);
	});
});
