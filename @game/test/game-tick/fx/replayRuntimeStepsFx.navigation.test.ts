import { expect, it } from "@effect/vitest";
import { z } from "zod";
import { Effect } from "effect";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { readSpaceInstanceIdFn } from "~test/space/fn/readSpaceInstanceIdFn";
import { observeEngineBoardFx } from "~test/engine-worker/support/observeEngineBoardFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";

const U = {
	outward: 11,
	inward: 12,
	start: 21,
	remote: 22,
	room2: 23,
	outwardLine: 101,
	inwardLine: 102,
} as const;
type Destination = z.infer<typeof SpaceDestinationSchema>;
const ownerFn = (uid: number, lineUid: number, runtimeMs: number, space: Destination) => ({
	uid,
	production: {
		lines: [
			{
				uid: lineUid,
				title: String(lineUid),
				input: [],
				runtimeMs,
				outcome: {
					type: "sequence" as const,
					outcome: [
						{
							type: "space" as const,
							space,
						},
					],
				},
			},
		],
	},
});
/** The outward Job navigates to remote first; the inward Job then navigates to `destination`. */
const createConfigFn = (destination: Destination) =>
	createTestConfigFn({
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.start,
			initialSpaceUids: [
				U.start,
			],
		},
		items: [
			ownerFn(U.outward, U.outwardLine, 100, {
				type: "space",
				spaceUid: U.remote,
			}),
			ownerFn(U.inward, U.inwardLine, 200, destination),
		],
		spaces: [
			{
				uid: U.start,
				width: 3,
				height: 1,
				board: [
					{
						itemUid: U.outward,
						x: 0,
						y: 0,
					},
					{
						itemUid: U.inward,
						x: 1,
						y: 0,
					},
				],
			},
			{
				uid: U.remote,
				width: 3,
				height: 1,
			},
			{
				uid: U.room2,
				width: 3,
				height: 1,
			},
		],
	});
const runFx = (steps: number[], destination: Destination = "previous") =>
	Effect.scoped(
		Effect.gen(function* () {
			const engine = yield* observeEngineBoardFx(createConfigFn(destination));
			const initial = engine.readCheckpointFn();
			for (const [itemUid, productionUid] of [
				[
					U.outward,
					U.outwardLine,
				],
				[
					U.inward,
					U.inwardLine,
				],
			]) {
				const owner = initial.state.items.find((item) => item.itemUid === itemUid);
				if (owner === undefined) throw new Error("Navigation fixture lost its owner.");
				engine.resultFn(engine.startLineFn(owner.id, productionUid ?? 0));
			}
			engine.consumeFn(engine.readFn());
			for (const elapsedMs of steps)
				expect(engine.advanceFn(elapsedMs / SimulationStepMs).outcome.kind).toBe("ok");
			const { state } = engine.readCheckpointFn();
			return {
				// The latest unconsumed Space transition the observed Board would present.
				liveCurrentSpaceChanged: engine.readFn().liveCurrentSpaceChanged,
				spaces: state.spaces,
				timeOfDayMs: state.timeOfDayMs,
				currentSpace: state.currentSpace,
				previousSpace: state.previousSpace,
				jobs: state.jobs.length,
			};
		}),
	);

it.effect("settles Previous Space between navigation steps and publishes no net-zero transition", () =>
	Effect.gen(function* () {
		const split = yield* runFx([
			100,
			SimulationStepMs * 2,
		]);
		const grouped = yield* runFx([
			100 + SimulationStepMs * 2,
		]);
		expect(grouped).toMatchObject({
			timeOfDayMs: 43_200_000 + 3 * 2_250,
			currentSpace: readSpaceInstanceIdFn({
				spaces: grouped.spaces,
				spaceUid: U.start,
			}),
			previousSpace: readSpaceInstanceIdFn({
				spaces: grouped.spaces,
				spaceUid: U.remote,
			}),
			jobs: 0,
		});
		expect(grouped.currentSpace).toBe(split.currentSpace);
		expect(grouped.previousSpace).toBe(split.previousSpace);
		expect(split.liveCurrentSpaceChanged).not.toBeNull();
		// Navigating out and back inside one grouped commit leaves no outer transition to present.
		expect(grouped.liveCurrentSpaceChanged).toBeNull();
	}),
);

it.effect(
	"does not overwrite the last fixed step's history with the outer transaction origin",
	() =>
		Effect.gen(function* () {
			const room2 = {
				type: "space",
				spaceUid: U.room2,
			} as const;
			const split = yield* runFx(
				[
					100,
					SimulationStepMs * 2,
				],
				room2,
			);
			const grouped = yield* runFx(
				[
					100 + SimulationStepMs * 2,
				],
				room2,
			);
			expect(grouped).toMatchObject({
				timeOfDayMs: 43_200_000 + 3 * 2_250,
				currentSpace: readSpaceInstanceIdFn({
					spaces: grouped.spaces,
					spaceUid: U.room2,
				}),
				previousSpace: readSpaceInstanceIdFn({
					spaces: grouped.spaces,
					spaceUid: U.remote,
				}),
				jobs: 0,
			});
			expect(grouped.previousSpace).toBe(split.previousSpace);
			expect(grouped.liveCurrentSpaceChanged).not.toBeNull();
		}),
);
