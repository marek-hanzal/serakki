import { Effect } from "effect";
import { expect, it } from "vitest";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import {
	createJobTestConfig,
	JobTestUids as U,
	prepareJobLineFx,
} from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it("replaces one Board and its Inventory tree while retaining another Space's exact work", () => {
	const config = createJobTestConfig();
	const replacementUid = 25;
	const phaseUid = 301;
	config.spaces.push({
		uid: replacementUid,
		title: "Replacement",
		atmosphereUid: U.atmosphere,
		width: 2,
		height: 1,
		mask: [],
		board: [
			{
				itemUid: U.tool,
				x: 1,
				y: 0,
			},
		],
	});
	config.items[U.water]!.interval = [
		...(config.items[U.water]!.interval ?? []).filter((timer) => timer.uid !== phaseUid),
		{
			uid: phaseUid,
			intervalMs: 10000,
			type: "sequence",
			outcome: [],
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.line,
			});
			const container = yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			yield* spawnItemFx({
				itemUid: U.tool,
				spaceUid: U.home,
				ownerItemId: container.id,
				position: {
					x: 0,
					y: 0,
				},
			});
			const otherOwner = yield* spawnItemFx({
				itemUid: U.forge,
				spaceUid: U.room7,
				position: {
					x: 0,
					y: 0,
				},
			});
			for (let index = 0; index < 6; index++)
				yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.room7,
					position: {
						x: 1 + (index % 3),
						y: Math.floor(index / 3),
					},
				});
			for (let index = 0; index < 2; index++)
				yield* spawnItemFx({
					itemUid: U.tool,
					spaceUid: U.room7,
					position: {
						x: index === 0 ? 4 : 0,
						y: 1,
					},
				});
			yield* startLineFx({
				ownerItemId: otherOwner.id,
				productionUid: U.line,
			});
			const before = yield* readRuntimeFx();
			const home = readSpaceInstanceIdFn({
				spaces: before.spaces,
				spaceUid: U.home,
			});
			const remote = readSpaceInstanceIdFn({
				spaces: before.spaces,
				spaceUid: U.room7,
			});
			if (home === undefined || remote === undefined)
				throw new Error("Expected both initialized Boards");
			const other = {
				items: before.items.filter((item) => item.location.space === remote),
				jobs: before.jobs.filter((job) => job.ownerItemId === otherOwner.id),
			};
			const sourceIds = new Set(
				before.items.filter((item) => item.location.space !== remote).map(({ id }) => id),
			);
			const otherIds = new Set(other.items.map(({ id }) => id));
			yield* assertRuntimeFx({
				runtime: before,
			});
			const transition = yield* modifyRuntimeFx((canonical) =>
				Effect.gen(function* () {
					const transition = yield* resetSpaceRuntimeFx({
						runtime: before,
						space: home,
						spaceUid: replacementUid,
					});
					return [
						transition,
						canonical,
						[],
					] as const;
				}),
			);
			expect(transition.removed.map(({ id }) => id)).toContain(owner.id);
			const after = transition.runtime;
			yield* assertRuntimeFx({
				runtime: after,
			});
			expect(before.jobs).toHaveLength(2);
			expect(after.items.filter(({ id }) => otherIds.has(id))).toEqual(other.items);
			expect(after.jobs).toEqual(other.jobs);
			expect(after.items.some(({ id }) => sourceIds.has(id))).toBe(false);
			expect(after.spaces).toEqual([
				{
					id: home,
					ownerId: 0,
					creatingDef: U.home,
					activeDef: replacementUid,
				},
				{
					id: remote,
					ownerId: 0,
					creatingDef: U.room7,
					activeDef: U.room7,
				},
			]);
			expect(after.items.filter(({ id }) => !otherIds.has(id))).toMatchObject([
				{
					item: {
						uid: U.tool,
					},
					location: {
						space: home,
						position: {
							x: 1,
							y: 0,
						},
					},
				},
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
