// @vitest-environment jsdom
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import { createBoardTransitionPresenterFx } from "~/game-scene/fx/createBoardTransitionPresenterFx";
import { createDropSubmissionFx } from "~/tile-interaction/fx/createDropSubmissionFx";
import {
	boardLocation,
	createActor,
	createItem,
	createReconcilerHarness,
	createRuntimeItem,
	projectionProbeState,
	transition,
} from "./createMainReconcilerFx.test/fixture";
const ActorIds = {
	swapSource: 10004,
	swapTarget: 10005,
	interactionResult: 10006,
	expiredSource: 10007,
};

const Uids = {
	interactionMoveContact: 1015,
	interactionReplace: 1016,
};

const Revisions = {
	swappedSource: 20001,
	swappedTarget: 20002,
	sourceBefore: 20003,
	targetBefore: 20004,
	committed: 20005,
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
				onSettledDropFn: (actor, swap) =>
					Effect.runSync(harness.reconciler.settleDroppedActorFx(actor, swap)),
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
			expect(Effect.runSync(submission.isSwapPendingFx(targetActor))).toBe(false);
			if (consumed) expect(harness.disappears[0]?.actor).toBe(targetActor);
			else
				expect(harness.travels[0]).toMatchObject({
					actor: targetActor,
					swap: false,
				});
		}
		if (contact) {
			const items = [
				createRuntimeItem(createItem(target.id, boardLocation)),
				createRuntimeItem(createItem(source.id, destination)),
			];
			latest = transition(
				2,
				[
					{
						type: GameEventEnumSchema.enum.ItemInteracted,
						space: boardLocation.space,
						sourceItemId: target.id,
						sourceItemUid: target.itemUid,
						targetItemId: source.id,
						targetItemUid: source.itemUid,
						via: "move",
						on: "apply",
						interactionUid: Uids.interactionMoveContact,
					},
				],
				{
					previousItems: items,
					items,
				},
			);
			presenter.presentFn(latest);
			expect(Effect.runSync(submission.isSwapPendingFx(targetActor))).toBe(false);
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
			const source = createItem(ActorIds.expiredSource, boardLocation);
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
				expect(actor.closed).toBe(true);
				if (replacement !== undefined) {
					replacement.dragging = true;
					replacement.container.renderOrder = 43;
					replacement.container.position.set(311, 127, 0);
				}
			} else {
				expect(replacement).toBeUndefined();
				expect(harness.disappears).toHaveLength(1);
				expect(actor.closed).toBe(false);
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
							revision: Revisions.committed,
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
				expect(replacement.container.renderOrder).toBe(43);
				expect(replacement.container.position).toMatchObject({
					x: 311,
					y: 127,
				});
			}
			harness.disappears[0]?.onCompleteFn?.();
			expect(actor.closed).toBe(true);
			Effect.runSync(submission.closeFx);
			Effect.runSync(harness.reconciler.closeFx);
		},
	);
});
