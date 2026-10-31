import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	Effect,
	board,
	expect,
	it,
	readRuntimeFx,
	run,
	spawnItemFx,
	startLineFx,
} from "./itemUnits.test/fixture";

it("preserves exact owner and depleted payer identities when their Lines do not remove them", () => {
	const result = run(
		Effect.gen(function* () {
			const owner = yield* spawnItemFx({
				id: "runtime:mixed-owner",
				itemUid: "producer:mixed-unit",
				location: board(0),
			});
			yield* spawnItemFx({
				id: "runtime:empty-target",
				itemUid: "units:empty",
				location: board(1),
			});
			for (const [id, location] of [
				[
					"runtime:mixed-blocker:2",
					board(2),
				],
				[
					"runtime:mixed-blocker:3",
					board(3),
				],
				[
					"runtime:mixed-blocker:4",
					board(0, 1),
				],
				[
					"runtime:mixed-blocker:5",
					board(1, 1),
				],
				[
					"runtime:mixed-blocker:6",
					board(2, 1),
				],
				[
					"runtime:mixed-blocker:7",
					board(3, 1),
				],
			] as const) {
				yield* spawnItemFx({
					id,
					itemUid: "item:blocker",
					location,
				});
			}
			yield* startLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:mixed-unit:work",
				}),
			});
			return {
				owner,
				runtime: yield* readRuntimeFx(),
			};
		}),
	);

	const owners = result.runtime.items.filter((item) => item.item.uid === "producer:mixed-unit");
	expect(owners).toHaveLength(1);
	expect(owners.find((item) => item.id === result.owner.id)).toMatchObject({
		remainingUnits: 1,
	});
	expect(
		result.runtime.items.find((item) => item.item.uid === "units:empty")?.remainingUnits,
	).toBe(0);
});
