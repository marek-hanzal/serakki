// long-file: 278 lines; one parametrized drop-settlement regression: each swap and interaction variant runs the same reconciler, presenter and submission timeline.
// @vitest-environment jsdom
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import type { DropItemResultSchema } from "~/item-interaction/schema/DropItemResultSchema";
import { createBoardTransitionPresenterFx } from "~/game-scene/fx/createBoardTransitionPresenterFx";
import { createDropSubmissionFx } from "~/tile-interaction/fx/createDropSubmissionFx";
import {
	boardLocation,
	createActor,
	createItem,
	createReconcilerHarness,
	contactHint,
	projectionProbeState,
	transition,
} from "./createMainReconcilerFx.test/fixture";
const ActorIds = {
	swapSource: 10004,
	swapTarget: 10005,
	interactionResult: 10006,
};

const Uids = {
	interactionReplace: 1016,
};

const Revisions = {
	swappedSource: 20001,
	swappedTarget: 20002,
	sourceBefore: 20003,
	targetBefore: 20004,
};

describe("main reconciliation / drop settlement", () => {
	it.each([
		"swap",
		"lifted swap",
		"superseded swap",
		"swap taken over by Move contact",
		"consumed swap target",
		"interaction",
	] as const)("settles %s without cancelling its already published feedback", async (kind) => {
		const swap = kind !== "interaction";
		const superseded = kind === "superseded swap";
		const contact = kind === "swap taken over by Move contact";
		const consumed = kind === "consumed swap target";
		const lifted = kind === "lifted swap" || superseded || consumed || contact;
		const source = createItem(ActorIds.swapSource, boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem(ActorIds.swapTarget, destination);
		const actor = createActor(source);
		const targetActor = createActor(target);
		const harness = createReconcilerHarness({
			actor,
		});
		Effect.runSync(harness.store.setActorFx(targetActor));
		projectionProbeState.main = [
			source,
			target,
		];
		let latest = transition(0);
		Effect.runSync(harness.reconciler.hydrateFx(latest));
		const reportCriticalFailureFn = vi.fn();
		const presenter = Effect.runSync(
			createBoardTransitionPresenterFx({
				host: document.createElement("div"),
				initialTransition: latest,
				initialReveal: false,
				readLatestTransitionFn: () => latest,
				applyTransitionFn: (frame, mode) =>
					Effect.runSync(
						mode === "present"
							? harness.reconciler.reconcileFx(frame)
							: harness.reconciler.hydrateFx(frame),
					),
				prepareBoardFx: Effect.void,
				resumeFramesFx: Effect.void,
				setLoadingFx: () => Effect.void,
				reportCriticalFailureFn,
				setInteractionBlockedFn: () => undefined,
			}),
		);
		await vi.waitFor(() => expect(Effect.runSync(presenter.isSettledFx)).toBe(true));
		let resolveDrop!: (result: DropItemResultSchema.Type) => void;
		const receipt = new Promise<DropItemResultSchema.Type>((resolveFn) => {
			resolveDrop = resolveFn;
		});
		const submission = Effect.runSync(
			createDropSubmissionFx({
				cursorGrab: {
					startFx: () => Effect.void,
					finishFx: () => Effect.void,
					closeFx: Effect.void,
				},
				dropPresentation: harness.dropPresentation,
				game: {
					requestFn: vi.fn().mockReturnValue(receipt),
					reportCriticalFailureFn,
				},
				onSettledDropFn: (actor, swap) =>
					Effect.runSync(harness.reconciler.settleDroppedActorFx(actor, swap)),
				onRejectedDropFn: () => undefined,
				surface: harness.surface,
			}).pipe(
				Effect.provideService(MainActorStore, harness.store),
				Effect.provideService(ActorAnimator, harness.animator),
			),
		);
		actor.dragging = true;
		actor.container.position.set(240, 130, 0);
		if (lifted) targetActor.container.position.z = 18;
		const before = targetActor.container.position.clone();
		Effect.runSync(
			submission.submitFx({
				actor,
				sourceItem: source,
				interactionId: 1,
				commandTarget: {
					kind: "slot",
					location: destination,
					occupant: {
						itemId: target.id,
						itemUid: target.itemUid,
					},
				},
				onReturnSettledFn: vi.fn(),
				swapTarget: lifted ? targetActor : undefined,
			}),
		);
		const replacement = createItem(ActorIds.interactionResult, destination);
		projectionProbeState.main = swap
			? [
					createItem(source.id, destination),
					createItem(target.id, boardLocation),
				]
			: [
					replacement,
				];
		latest = transition(1);
		presenter.presentFn(latest);
		if (lifted) {
			expect(harness.travels).toHaveLength(0);
			expect(targetActor.container.position).toEqual(before);
		} else if (swap)
			expect(harness.travels.map(({ actor }) => actor)).toEqual([
				targetActor,
			]);
		else {
			expect(harness.crossfades).toHaveLength(1);
			expect(harness.crossfades[0]?.outgoing).toBe(targetActor);
		}
		if (superseded || consumed) {
			projectionProbeState.main = [
				createItem(source.id, destination),
			];
			if (superseded)
				projectionProbeState.main.push(
					createItem(target.id, {
						...boardLocation,
						position: {
							x: 2,
							y: 0,
						},
					}),
				);
			latest = transition(2);
			presenter.presentFn(latest);
			expect(targetActor.container.position).toEqual(before);
			expect(
				Effect.runSync(harness.dropPresentation.readSwapFx(targetActor)),
			).toBeUndefined();
			if (consumed) expect(harness.disappears[0]?.actor).toBe(targetActor);
			else
				expect(harness.travels[0]).toMatchObject({
					actor: targetActor,
					swap: false,
				});
		}
		if (contact) {
			latest = transition(2, [
				contactHint(
					2,
					{
						...target,
						location: boardLocation,
					},
					{
						...source,
						location: destination,
					},
				),
			]);
			presenter.presentFn(latest);
			expect(
				Effect.runSync(harness.dropPresentation.readSwapFx(targetActor)),
			).toBeUndefined();
			expect(targetActor.container.position).toEqual(before);
			expect(harness.travels[0]?.actor).toBe(targetActor);
		}
		resolveDrop(
			swap
				? {
						kind: "swap",
						source: {
							itemId: source.id,
							revision: Revisions.swappedSource,
							previousLocation: boardLocation,
							location: destination,
						},
						target: {
							itemId: target.id,
							revision: Revisions.swappedTarget,
							previousLocation: destination,
							location: boardLocation,
						},
					}
				: {
						kind: "interaction",
						interactionUid: Uids.interactionReplace,
						on: "apply",
						source: {
							itemId: source.id,
							previousRevision: Revisions.sourceBefore,
							previousLocation: boardLocation,
							current: null,
						},
						target: {
							itemId: target.id,
							itemUid: target.itemUid,
							previousRevision: Revisions.targetBefore,
							previousLocation: destination,
							current: null,
						},
					},
		);
		await vi.waitFor(() =>
			expect(Effect.runSync(harness.dropPresentation.isPendingActorFx(source.id))).toBe(
				false,
			),
		);
		if (swap) {
			expect(harness.travels.map(({ actor }) => actor)).toEqual(
				consumed
					? [
							actor,
						]
					: [
							targetActor,
							actor,
						],
			);
			expect(Effect.runSync(harness.presentation.isTravelingFx(targetActor))).toBe(!consumed);
			if (!consumed && !contact) expect(harness.travels[0]?.swap).toBe(lifted && !superseded);
			if (lifted) expect(targetActor.container.position).toEqual(before);
			if (!consumed && !superseded && !contact) expect(harness.canceledChannels).toEqual([]);
		} else {
			expect(harness.crossfades).toHaveLength(1);
			expect(targetActor.closed).toBe(false);
			presenter.presentFn(transition(2));
			expect(targetActor.closed).toBe(false);
			harness.crossfades[0]?.onCompleteFn?.();
			expect(targetActor.closed).toBe(true);
		}
		expect(actor.dragging).toBe(false);
		expect(reportCriticalFailureFn).not.toHaveBeenCalled();
		Effect.runSync(submission.closeFx);
		Effect.runSync(presenter.closeFx);
		Effect.runSync(harness.reconciler.closeFx);
	});
});
