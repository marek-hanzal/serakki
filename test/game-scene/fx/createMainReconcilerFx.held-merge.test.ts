import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
	boardLocation,
	createActor,
	createItem,
	createRuntimeItem,
	createReconcilerHarness,
	projectionProbeState,
	transition,
} from "./createMainReconcilerFx.test/fixture";

describe("held Move merge target", () => {
	it.each([
		"replace",
		"remove",
	] as const)(
		"projects %s into the held gesture while incoming travel targets the original cell",
		(effect) => {
			const source = createItem("incoming", boardLocation);
			const target = createItem("held", {
				...boardLocation,
				position: {
					x: 1,
					y: 0,
				},
			});
			const sourceActor = createActor(source);
			const targetActor = createActor(target);
			targetActor.dragging = true;
			targetActor.container.position.set(700, 800);
			const harness = createReconcilerHarness({
				actor: sourceActor,
			});
			Effect.runSync(harness.store.setActorFx(targetActor));
			const replacement = createItem(target.id, target.location, {
				itemUid: "result",
				revision: "revision:result",
			});
			projectionProbeState.main =
				effect === "replace"
					? [
							replacement,
						]
					: [];
			Effect.runSync(
				harness.reconciler.reconcileFx(
					transition(
						2,
						[
							{
								type: "item:merged",
								space: readSpaceInstanceIdFn({
									spaceUid: "home",
								}),
								sourceItemId: source.id,
								sourceItemUid: source.itemUid,
								targetItemId: target.id,
								targetItemUid: target.itemUid,
								action: "consume",
								effect,
								resultItemUid: effect === "replace" ? "result" : undefined,
								via: "move",
							},
						],
						{
							previousItems: [
								createRuntimeItem(source),
								createRuntimeItem(target),
							],
							items:
								effect === "replace"
									? [
											createRuntimeItem(replacement),
										]
									: [],
						},
					),
				),
			);
			expect(harness.travels).toHaveLength(1);
			expect(harness.travels[0]?.readTargetFn?.()).toMatchObject({
				x: 40,
				y: 60,
			});
			expect(targetActor.container.position).toMatchObject({
				x: 700,
				y: 800,
			});
			if (effect === "replace") {
				expect(targetActor.item).toBe(replacement);
				expect(targetActor.dragging).toBe(true);
				expect(harness.detached).not.toContain(targetActor);
			} else {
				expect(harness.canonicalItems.has(target.id)).toBe(false);
				expect(harness.detached).toContain(targetActor);
				expect(targetActor.dragging).toBe(false);
			}
			Effect.runSync(harness.reconciler.closeFx);
		},
	);
});
