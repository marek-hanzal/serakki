import { Effect } from "effect";
import { expect, it } from "vitest";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { runBlueprint, spawnBlueprintFx } from "./completeJobTransitionFx.blueprint.test/fixture";

it("rolls back the target when a by-product cannot be placed", () => {
	const runtime = runBlueprint(
		Effect.gen(function* () {
			const space = readSpaceInstanceIdFn({
				spaceUid: "home",
			});
			const owner = yield* spawnBlueprintFx({
				id: "runtime:blueprint",
				space,
				itemUid: "blueprint:outcome",
				x: 0,
				y: 0,
			});
			for (const [index, position] of [
				{
					x: 1,
					y: 0,
				},
				{
					x: 2,
					y: 0,
				},
				{
					x: 0,
					y: 1,
				},
				{
					x: 1,
					y: 1,
				},
			].entries())
				yield* spawnItemFx({
					id: `blocker:${index}`,
					itemUid: "item:blocker",
					location: {
						scope: "board",
						space,
						position,
					},
				});
			yield* startLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:blueprint:outcome",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			return yield* readRuntimeFx();
		}),
	);
	expect(runtime.items.some(({ item }) => item.uid === "blueprint:outcome")).toBe(true);
	expect(
		runtime.items.some(
			({ item }) => item.uid === "item:target-unlimited" || item.uid === "item:byproduct",
		),
	).toBe(false);
	expect(runtime.jobs).toMatchObject([
		{
			remainingMs: 0,
		},
	]);
});
