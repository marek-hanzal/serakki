import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { createDragActor } from "~test/tile-interaction/fx/MainDragController.test/actors";
import { useGameFx } from "~test/support/useGameFx";
import {
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import {
	outboundFn,
	owner,
	runtimeFn,
} from "~test/production-delivery/fx/advanceDeliveriesRuntimeFx.test/fixtures";
import { advanceDeliveriesRuntimeFx } from "~/production-delivery/fx/advanceDeliveriesRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeFx } from "~/game-runtime/context/RuntimeFx";

import {
	createItem,
	mountController,
	pointer,
	previewTestState as previewState,
	item,
} from "~test/tile-interaction/fx/MainDragController.test/fixture";

describe("main drag controller: preview", () => {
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

	it("refreshes a stationary pointer target when its canonical identity changes", () => {
		const eligible = createItem("runtime:eligible", 1);
		const mounted = mountController({
			targetItems: [
				eligible,
			],
		});
		previewState.actorKinds.set(eligible.id, "merge");
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		expect(previewState.readsByActorId.get(eligible.id)).toBeUndefined();

		mounted.setOccupant(eligible);
		mounted.setCommandTarget({
			kind: "slot",
			location: eligible.location,
			occupant: {
				itemId: eligible.id,
				revision: eligible.revision,
			},
		});
		Effect.runSync(mounted.controller.requestRefreshFx);
		mounted.flushFrame();

		expect(previewState.readsByActorId.get(eligible.id)).toBe(1);
	});
});

describe("manual drop target feedback", () => {
	const target = createItem("runtime:target", 1);
	const mountTarget = () => {
		const mounted = mountController({
			targetItems: [
				target,
			],
		});
		mounted.setOccupant(target);
		mounted.setCommandTarget({
			kind: "slot",
			location: target.location,
			occupant: {
				itemId: target.id,
				revision: target.revision,
			},
		});
		previewState.actorKinds.set(target.id, "swap");
		mounted.actorEvents.emit("pointerdown", pointer(10, 20));
		mounted.stage.emit("globalpointermove", pointer(30, 20));
		mounted.flushFrame();
		return mounted;
	};

	it("enlarges the same target when a stationary drag becomes accepted", () => {
		const mounted = mountTarget();
		const targetActor = mounted.actors.get(target.id);
		expect(mounted.animations.filter(({ channel }) => channel === "drop-target")).toMatchObject(
			[
				{
					actor: targetActor,
					toFactor: 0.8,
				},
			],
		);
		mounted.stage.emit("globalpointermove", pointer(31, 20));
		mounted.flushFrame();
		expect(mounted.animations.filter(({ channel }) => channel === "drop-target")).toHaveLength(
			1,
		);

		const revised = {
			...target,
			revision: "revision:accepting",
		};
		mounted.setOccupant(revised);
		mounted.setCommandTarget({
			kind: "slot",
			location: revised.location,
			occupant: {
				itemId: revised.id,
				revision: revised.revision,
			},
		});
		previewState.actorKinds.set(target.id, "merge");
		Effect.runSync(mounted.controller.requestRefreshFx);
		mounted.flushFrame();
		expect(mounted.animations.filter(({ channel }) => channel === "drop-target")).toMatchObject(
			[
				{
					actor: targetActor,
					toFactor: 0.8,
				},
				{
					actor: targetActor,
					toFactor: expect.any(Number),
				},
			],
		);
		const accepted = mounted.animations
			.filter(({ channel }) => channel === "drop-target")
			.at(-1);
		expect(accepted?.channel === "drop-target" ? accepted.toFactor : undefined).toBeGreaterThan(
			1,
		);
		Effect.runSync(mounted.controller.closeFx);
		expect(mounted.presentationWrites.at(-1)).toMatchObject({
			actor: targetActor,
			channel: "drop-target",
			factor: 1,
		});
	});

	it("restores the old target when the pointer leaves and never dims the dragged actor", () => {
		const mounted = mountTarget();
		mounted.setOccupant(mounted.actor.item);
		mounted.setCommandTarget({
			kind: "slot",
			location: mounted.actor.item.location,
			occupant: {
				itemId: mounted.actor.item.id,
				revision: mounted.actor.item.revision,
			},
		});
		previewState.kind = "reject";
		mounted.stage.emit("globalpointermove", pointer(40, 20));
		mounted.flushFrame();
		const feedback = mounted.animations.filter(({ channel }) => channel === "drop-target");
		expect(feedback).toHaveLength(2);
		expect(feedback.at(-1)).toMatchObject({
			actor: mounted.actors.get(target.id),
			toFactor: 1,
		});
		expect(feedback.some(({ actor }) => actor === mounted.actor)).toBe(false);
		Effect.runSync(mounted.controller.closeFx);
	});

	it.each([
		"release",
		"cancel",
		"overlay",
	] as const)("restores the target on %s", (ending) => {
		const mounted = mountTarget();
		// biome-ignore lint/plugin/no-switch: Each ending triggers a distinct imperative gesture against the same mounted controller.
		switch (ending) {
			case "release":
				mounted.stage.emit("pointerup", pointer(30, 20));
				break;
			case "cancel":
				mounted.stage.emit("pointercancel", pointer(30, 20));
				break;
			case "overlay":
				Effect.runSync(mounted.controller.setInteractionBlockedFx(true));
				break;
		}
		expect(
			mounted.animations.filter(({ channel }) => channel === "drop-target").at(-1),
		).toMatchObject({
			actor: mounted.actors.get(target.id),
			toFactor: 1,
		});
		Effect.runSync(mounted.controller.closeFx);
	});

	it("resets the exact detached target and clears feedback during teardown", () => {
		const mounted = mountTarget();
		const oldTarget = mounted.actors.get(target.id)!;
		Effect.runSync(mounted.controller.detachActorFx(oldTarget));
		expect(mounted.presentationWrites.at(-1)).toMatchObject({
			actor: oldTarget,
			channel: "drop-target",
			factor: 1,
		});
		const replacement = createDragActor(target);
		mounted.actors.set(target.id, replacement);
		Effect.runSync(mounted.controller.requestRefreshFx);
		mounted.flushFrame();
		expect(
			mounted.animations.filter(({ channel }) => channel === "drop-target").at(-1),
		).toMatchObject({
			actor: replacement,
			toFactor: 0.8,
		});
		Effect.runSync(mounted.controller.closeFx);
		expect(
			mounted.presentationWrites.filter(({ channel }) => channel === "drop-target").at(-1),
		).toMatchObject({
			actor: replacement,
			factor: 1,
		});
	});
});
