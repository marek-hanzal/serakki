import { expect, it } from "@effect/vitest";
import { z } from "zod";
import { Effect } from "effect";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import { readSpaceInstanceIdFn } from "~test/space/fn/readSpaceInstanceIdFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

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
			time: 720,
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
const eventTypes = z.array(
	z
		.object({
			type: z.string(),
		})
		.catchall(z.unknown()),
);
const runFx = (steps: number[], destination: Destination = "previous") =>
	Effect.scoped(
		Effect.gen(function* () {
			const engine = yield* createStartedEngineFixtureFx({
				config: prepareGameConfigFn(createConfigFn(destination)),
			});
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
			let events: readonly unknown[] = [];
			for (const elapsedMs of steps) {
				const reply = engine.advanceFn(elapsedMs / SimulationStepMs);
				expect(reply.outcome.kind).toBe("ok");
				events = reply.events;
			}
			const { state } = engine.readCheckpointFn();
			return {
				events: eventTypes
					.parse(events)
					.filter(({ type }) => type === "current-space:changed"),
				spaces: state.spaces,
				time: state.time,
				currentSpace: state.currentSpace,
				previousSpace: state.previousSpace,
				jobs: state.jobs.length,
			};
		}),
	);

it.effect("settles Previous Space between navigation steps sharing one publication", () =>
	Effect.gen(function* () {
		const split = yield* runFx([
			100,
			SimulationStepMs * 2,
		]);
		const grouped = yield* runFx([
			100 + SimulationStepMs * 2,
		]);
		expect(grouped).toMatchObject({
			time: 720 + (1 + (SimulationStepMs * 2) / 100) * 0.0375,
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
		// The outer transition is net-zero, despite navigation in both complete steps.
		expect(grouped.events).toEqual([]);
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
				time: 720 + (1 + (SimulationStepMs * 2) / 100) * 0.0375,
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
			expect(grouped.events).toEqual([
				{
					type: "current-space:changed",
					previousSpace: readSpaceInstanceIdFn({
						spaces: grouped.spaces,
						spaceUid: U.start,
					}),
					currentSpace: readSpaceInstanceIdFn({
						spaces: grouped.spaces,
						spaceUid: U.room2,
					}),
				},
			]);
		}),
);
