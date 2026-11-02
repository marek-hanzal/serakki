import { constantConditions } from "~test/condition/support/constantConditions";
import { ItemDragEvent } from "~/tile-interaction/constant/ItemDragEvent";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createDragActor } from "~test/tile-interaction/fx/MainDragController.test/actors";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { advanceDeliveriesRuntimeFx } from "~/production-delivery/fx/advanceDeliveriesRuntimeFx";
import {
	outboundFn,
	owner,
	runtimeFn,
} from "~test/production-delivery/fx/advanceDeliveriesRuntimeFx.test/fixtures";
import {
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { useGameFx } from "~test/support/useGameFx";

import {
	item,
	createItem,
	mountController,
	pointer,
	previewTestState as previewState,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";

describe("main drag controller: preview", () => {
	it("keeps directional targets and transport receivers clear before newborn publication and retires assistance with the drag", () => {
		const target = createItem("target", 1);
		const reverse = createItem("reverse", 2);
		const portal = createItem("portal", 3);
		const definitionFn = (uid: string, interaction: unknown) =>
			ItemSchema.parse({
				ui: "simple-production",
				trigger: "open",
				...constantConditions,
				uid,
				progress: "default",
				title: uid,
				description: "Test definition.",
				artwork: {
					scale: 0.8,
					materialUid: "artwork:test",
				},
				interactions: interaction,
			});
		const sourceRule = {
			uid: "interaction:source",
			on: "apply",
			first: "dragged",
			selector: {
				type: "item",
				itemUid: target.itemUid,
			},
		};
		const mounted = mountController({
			targetItems: [
				target,
				reverse,
				portal,
			],
			itemDefinitions: new Map([
				[
					item.itemUid,
					definitionFn(item.itemUid, [
						sourceRule,
					]),
				],
				[
					target.itemUid,
					definitionFn(target.itemUid, undefined),
				],
				[
					reverse.itemUid,
					definitionFn(reverse.itemUid, [
						{
							...sourceRule,
							selector: {
								type: "item",
								itemUid: item.itemUid,
							},
						},
					]),
				],
				[
					portal.itemUid,
					definitionFn(portal.itemUid, [
						{
							uid: "interaction:portal",
							on: "receive",
							selector: {
								type: "any",
							},
							first: "dragged",
						},
					]),
				],
			]),
		});
		const startFn = () => {
			mounted.actorEvents.emit("pointerdown", pointer(10, 20));
			mounted.stage.emit("globalpointermove", pointer(30, 20));
			mounted.flushFrame();
		};
		const refreshFn = () => Effect.runSync(mounted.controller.refreshAssistanceFx);
		const alphaFn = (id: string) => mounted.actors.get(id)?.lifecycleLayer.alpha;
		startFn();
		expect(alphaFn(reverse.id)).toBe(1);
		mounted.setSimpleMode(true);
		refreshFn();
		expect(alphaFn(item.id)).toBe(1);
		expect(alphaFn(target.id)).toBe(1);
		expect(alphaFn(reverse.id)).toBe(0.5);
		expect(alphaFn(portal.id)).toBe(1);
		const admittedAnimations = mounted.animations.length;
		refreshFn();
		expect(mounted.animations).toHaveLength(admittedAnimations);

		const bornItem = createItem("newborn", 4);
		const born = createDragActor(bornItem);
		mounted.canonicalItems.set(bornItem.id, bornItem);
		Effect.runSync(mounted.controller.prepareActorAssistanceFx(born));
		expect(born.container.parent).toBeNull();
		expect(born.lifecycleLayer.alpha).toBe(0.5);
		mounted.actors.set(bornItem.id, born);
		const relevant = createDragActor({
			...bornItem,
			id: "relevant:newborn",
			itemUid: portal.itemUid,
		});
		Effect.runSync(mounted.controller.prepareActorAssistanceFx(relevant));
		expect(relevant.lifecycleLayer.alpha).toBe(1);

		// Canonical replacement precedes physical face updates in the reconciler.
		mounted.canonicalItems.set(target.id, {
			...target,
			itemUid: reverse.itemUid,
		});
		refreshFn();
		expect(alphaFn(target.id)).toBe(0.5);
		mounted.canonicalItems.set(item.id, {
			...item,
			itemUid: reverse.itemUid,
		});
		mounted.canonicalItems.set(target.id, {
			...target,
			itemUid: item.itemUid,
		});
		refreshFn();
		expect(alphaFn(target.id)).toBe(1);

		mounted.setSimpleMode(false);
		refreshFn();
		expect(alphaFn(reverse.id)).toBe(1);
		mounted.setSimpleMode(true);
		refreshFn();
		expect(alphaFn(reverse.id)).toBe(0.5);
		Effect.runSync(mounted.controller.cancelInteractionFx);
		expect(alphaFn(reverse.id)).toBe(1);
		startFn();
		mounted.canonicalItems.delete(item.id);
		refreshFn();
		expect(alphaFn(reverse.id)).toBe(1);
		Effect.runSync(mounted.controller.closeFx);
		expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
	});

	it("invalidates an unchanged empty target after delivery contact releases its canonical lease", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const source = {
					id: item.id,
					revision: item.revision,
					item: inputRuntimeTestConfig.items.water!,
					location: item.location,
				};
				const runtime = runtimeFn([
					source,
					{
						...owner,
						location: sourceLocation(4),
					},
					outboundFn("outbound:water", 1),
				]);
				yield* modifyRuntimeFx(() =>
					Effect.succeed([
						undefined,
						runtime,
					] as const),
				);
				const context = yield* Effect.context<GameConfigFx | RuntimeFx>();
				const runSyncFn = Effect.runSyncWith(context);
				const mounted = mountController();
				previewState.readPreviewFn = (command) => runSyncFn(readDropItemPreviewFx(command));
				mounted.setCommandTarget({
					kind: "slot",
					location: sourceLocation(1),
					occupant: null,
				});
				mounted.actorEvents.emit("pointerdown", pointer(10, 20));
				mounted.stage.emit("globalpointermove", pointer(30, 20));
				mounted.flushFrame();
				expect(mounted.dropFeedback.mock.calls.at(-1)?.[1]).toBe("reject");
				expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
					expect.objectContaining({
						type: ItemDragEvent,
						detail: "reject",
					}),
				);
				mounted.stage.emit("globalpointermove", pointer(31, 20));
				mounted.flushFrame();
				expect(previewState.reads).toBe(1);

				yield* modifyRuntimeFx((current) =>
					advanceDeliveriesRuntimeFx(current).pipe(
						Effect.map(
							(advanced) =>
								[
									undefined,
									advanced.runtime,
									advanced.events,
								] as const,
						),
					),
				);
				const advanced = yield* readRuntimeFx();
				expect(advanced.items.find(({ id }) => id === source.id)).toBe(source);
				expect(
					advanced.items.find(({ id }) => id === "outbound:water")?.location.scope,
				).toBe("input");
				for (let refresh = 0; refresh < 3; refresh += 1) {
					yield* mounted.controller.requestRefreshFx;
				}
				expect(previewState.reads).toBe(1);
				mounted.flushFrame();
				expect(previewState.reads).toBe(2);
				expect(mounted.dropFeedback.mock.calls.at(-1)?.[1]).toBe("move");
				expect(mounted.dispatchCanvasEvent).toHaveBeenLastCalledWith(
					expect.objectContaining({
						type: ItemDragEvent,
						detail: "move",
					}),
				);
				mounted.stage.emit("globalpointermove", pointer(32, 20));
				mounted.flushFrame();
				expect(previewState.reads).toBe(2);
				expect(mounted.reportCriticalFailureFn).not.toHaveBeenCalled();
				yield* mounted.controller.closeFx;
			}).pipe(
				useGameFx({
					config: inputRuntimeTestConfig,
				}),
			),
		);
	});
});
