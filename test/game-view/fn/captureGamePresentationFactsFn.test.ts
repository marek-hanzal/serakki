import { expect, it } from "vitest";
import { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { captureGamePresentationFactsFn } from "~/game-view/fn/captureGamePresentationFactsFn";
import { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { runtime, owner, activeProductionUid } from "../fx/readGameDetailViewFx.test/fixture";

it("retains the exact movement contact when Apply/Receive retires the target before publication", () => {
	if (owner.location.scope !== "board") throw new Error("Expected a Board source.");
	const targetLocation = {
		...owner.location,
		position: {
			x: 2,
			y: 0,
		},
	};
	const transition = CommittedTransitionSchema.parse({
		sequence: 8,
		previousRuntime: runtime,
		runtime,
		events: [
			{
				type: "item:interacted",
				via: "move",
				space: runtime.currentSpace,
				sourceItemId: owner.id,
				sourceItemUid: owner.item.uid,
				targetItemId: "retired-target",
				targetItemUid: "supply",
				targetLocation,
				interactionUid: "receive:source",
				on: "receive",
			},
		],
	});
	expect(
		captureGamePresentationFactsFn({
			transition,
		}).facts.find((fact) => fact.kind === "move-contact"),
	).toEqual({
		kind: "move-contact",
		sequence: 8,
		space: runtime.currentSpace,
		source: {
			itemId: owner.id,
			itemUid: owner.item.uid,
			location: owner.location,
		},
		target: {
			itemId: "retired-target",
			itemUid: "supply",
			location: targetLocation,
		},
	});
});

it("captures a watched zero-duration start even when no active Job survives the publication", () => {
	const transition = CommittedTransitionSchema.parse({
		sequence: 9,
		previousRuntime: runtime,
		runtime: {
			...runtime,
			jobs: [],
		},
		events: [
			{
				type: "job:started",
				space: runtime.currentSpace,
				jobId: "instant",
				ownerItemId: owner.id,
				itemUid: owner.item.uid,
				productionUid: activeProductionUid,
			},
			{
				type: "job:completed",
				space: runtime.currentSpace,
				jobId: "instant",
				ownerItemId: owner.id,
				itemUid: owner.item.uid,
				productionUid: activeProductionUid,
			},
		],
	});
	expect(
		captureGamePresentationFactsFn({
			transition,
		}).facts.every((fact) => fact.kind === "audio"),
	).toBe(true);
	expect(
		captureGamePresentationFactsFn({
			transition,
			detailOwnerItemId: "another",
		}).facts.every((fact) => fact.kind === "audio"),
	).toBe(true);
	const result = captureGamePresentationFactsFn({
		transition,
		detailOwnerItemId: owner.id,
	});
	expect(result.overflow).toBe(false);
	expect(result.facts.filter((fact) => fact.kind === "production-started")).toEqual([
		{
			kind: "production-started",
			sequence: 9,
			space: runtime.currentSpace,
			ownerItemId: owner.id,
			productionUid: activeProductionUid,
		},
	]);
	expect(GameViewSchema.shape.hints.parse(structuredClone(result.facts))).toEqual(result.facts);
	const full = Array.from(
		{
			length: 128,
		},
		() => result.facts[0]!,
	);
	expect(
		captureGamePresentationFactsFn({
			transition,
			previous: full,
			detailOwnerItemId: owner.id,
		}),
	).toEqual({
		overflow: true,
		facts: [],
	});
});
