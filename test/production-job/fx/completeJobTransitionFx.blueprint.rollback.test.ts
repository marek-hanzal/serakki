import { Effect } from "effect";
import { expect, it } from "vitest";
import { BlueprintTestUids as U } from "./completeJobTransitionFx.blueprint.test/config";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { runBlueprint, spawnBlueprintFx } from "./completeJobTransitionFx.blueprint.test/fixture";

it("rolls back the target when a by-product cannot be placed", () => {
	const runtime = runBlueprint(
		Effect.gen(function* () {
			const owner = yield* spawnBlueprintFx({
				itemUid: U.blueprint,
				x: 0,
				y: 0,
			});
			for (const position of [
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
			])
				yield* spawnItemFx({
					itemUid: U.blocker,
					spaceUid: U.home,
					position,
				});
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.line,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			return yield* readRuntimeFx();
		}),
	);
	expect(runtime.items.some(({ item }) => item.uid === U.blueprint)).toBe(true);
	expect(
		runtime.items.some(({ item }) => item.uid === U.target || item.uid === U.byproduct),
	).toBe(false);
	expect(runtime.jobs).toMatchObject([
		{
			remainingMs: 0,
		},
	]);
});
