import { expect, it } from "vitest";
import { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { captureGamePresentationFactsFn } from "~/game-view/fn/captureGamePresentationFactsFn";
import { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { runtime, owner, retiredExecutionUid } from "../fx/readGameDetailViewFx.test/fixture";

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
				executionUid: retiredExecutionUid,
			},
			{
				type: "job:completed",
				space: runtime.currentSpace,
				jobId: "instant",
				ownerItemId: owner.id,
				itemUid: owner.item.uid,
				executionUid: retiredExecutionUid,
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
			executionUid: retiredExecutionUid,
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
