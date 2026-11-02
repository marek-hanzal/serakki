import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import { createBoardTransitionPresenterFx } from "~/game-scene/fx/createBoardTransitionPresenterFx";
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
		"swap",
		"interaction",
	] as const)("settles %s without cancelling its already published feedback", async (kind) => {
		const source = createItem("runtime:swap-source", boardLocation);
		const destination = {
			...boardLocation,
			position: {
				x: 1,
				y: 0,
			},
		};
		const target = createItem("runtime:swap-target", destination);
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
				initialTransition: latest,
				readLatestTransitionFn: () => latest,
				applyTransitionFn: (frame, mode) =>
					Effect.runSync(
						mode === "present"
							? harness.reconciler.reconcileFx(frame)
							: harness.reconciler.hydrateFx(frame),
					),
				renderBoardFn: async () => undefined,
				reportCriticalFailureFn,
				setInteractionBlockedFn: () => undefined,
			}),
		);
		let resolveDrop!: (result: DropItemResult) => void;
		const receipt = new Promise<DropItemResult>((resolveFn) => {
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
				onSettledDropFn: (actor) =>
					Effect.runSync(harness.reconciler.settleDroppedActorFx(actor)),
				surface: harness.surface,
			}).pipe(
				Effect.provideService(MainActorStore, harness.store),
				Effect.provideService(ActorAnimator, harness.animator),
			),
		);
		actor.dragging = true;
		actor.container.position.set(240, 130);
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
			}),
		);
		const replacement = createItem("runtime:interaction-result", destination);
		projectionProbeState.main =
			kind === "swap"
				? [
						createItem(source.id, destination),
						createItem(target.id, boardLocation),
					]
				: [
						replacement,
					];
		latest = transition(1);
		presenter.presentFn(latest);
		if (kind === "swap")
			expect(harness.travels.map(({ actor }) => actor)).toEqual([
				targetActor,
			]);
		else {
			expect(harness.crossfades).toHaveLength(1);
			expect(harness.crossfades[0]?.outgoing).toBe(targetActor);
		}
		resolveDrop(
			kind === "swap"
				? {
						kind: "swap",
						source: {
							itemId: source.id,
							revision: "swapped-source",
							previousLocation: boardLocation,
							location: destination,
						},
						target: {
							itemId: target.id,
							revision: "swapped-target",
							previousLocation: destination,
							location: boardLocation,
						},
					}
				: {
						kind: "interaction",
						interactionUid: "interaction:replace",
						on: "apply",
						source: {
							itemId: source.id,
							previousRevision: "source:before",
							previousLocation: boardLocation,
							current: null,
						},
						target: {
							itemId: target.id,
							itemUid: target.itemUid,
							previousRevision: "target:before",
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
		if (kind === "swap") {
			expect(harness.travels.map(({ actor }) => actor)).toEqual([
				targetActor,
				actor,
			]);
			expect(Effect.runSync(harness.presentation.isTravelingFx(targetActor))).toBe(true);
			expect(harness.canceledChannels).toEqual([]);
		} else {
			expect(harness.crossfades).toHaveLength(1);
			expect(targetActor.container.destroyed).toBe(false);
			presenter.presentFn(transition(2));
			expect(targetActor.container.destroyed).toBe(false);
			harness.crossfades[0]?.onCompleteFn?.();
			expect(targetActor.container.destroyed).toBe(true);
		}
		expect(actor.dragging).toBe(false);
		expect(reportCriticalFailureFn).not.toHaveBeenCalled();
		Effect.runSync(submission.closeFx);
		Effect.runSync(presenter.closeFx);
		Effect.runSync(harness.reconciler.closeFx);
	});
	it.each([
		[
			"removed",
			"move",
		],
		[
			"replaced",
			"reject",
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
						requestFn: vi.fn().mockReturnValue(drop),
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
					interactionId: 1,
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
							revision: "committed",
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
