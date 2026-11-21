import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { z } from "zod";
import {
	configFn,
	itemOutcome,
	setupFx,
	SettlementTestUids as U,
	spaceFn,
	tableFn,
} from "./OutcomeSettlement.test/fixture";

it.effect(
	"explicit Remove completes earned Production on a full Board, removes only the exact owner and keeps the captured origin",
	() =>
		Effect.gen(function* () {
			const config = configFn(
				tableFn([
					{
						type: "playlist",
						playlistUid: U.ambient,
					},
					{
						type: "remove",
					},
					spaceFn({
						type: "space",
						spaceUid: U.room2,
					}),
				]),
				2,
			);
			const home = config.spaces.find(({ uid }) => uid === U.home);
			if (home === undefined) throw new Error("Remove fixture lost its home.");
			// A same-definition twin fills the only other cell, leaving no return capacity.
			home.board = [
				{
					itemUid: U.owner,
					x: 1,
					y: 0,
				},
			];
			const f = yield* setupFx(config),
				twin = f.initial.state.items[1];
			f.startFn();
			const events = f.stepFn(),
				after = f.engine.readCheckpointFn();
			expect(after.state.items).toEqual([
				twin,
			]);
			expect(after.state.jobs).toEqual([]);
			expect(after.state.currentPlaylistUid).toBe(U.ambient);
			expect(after.state.currentSpace).toBe(
				after.state.spaces.find(({ creatingDef }) => creatingDef === U.room2)?.id,
			);
			expect(
				events.some(({ type }) => type === "item:placed" || type === "job:aborted"),
			).toBe(false);
			expect(events.filter(({ type }) => type === "item:removed")).toMatchObject([
				{
					snapshot: {
						id: f.owner.id,
					},
				},
			]);
			expect(events).toContainEqual({
				type: "item:disappeared",
				space: f.owner.location.space,
				itemId: f.owner.id,
				itemUid: U.owner,
				location: f.owner.location,
			});
		}),
);
it.effect("reports explicit removal while a later reset erases same-transaction Item output", () =>
	Effect.gen(function* () {
		const config = configFn(
			tableFn([
				{
					type: "remove",
				},
				itemOutcome,
				{
					type: "space-reset",
					spaceUid: U.empty,
				},
			]),
		);
		const f = yield* setupFx(config);
		f.startFn();
		const events = f.stepFn();
		expect(f.engine.readCheckpointFn().state.items).toEqual([]);
		expect(events.map(({ type }) => type)).toContain("space:reset");
		expect(events.map(({ type }) => type)).toContain("item:disappeared");
		expect(events.some(({ type }) => type === "item:spawned")).toBe(false);
		for (const event of events.filter(({ type }) => type === "item:removed"))
			expect(
				z
					.object({
						snapshot: z.object({
							itemUid: z.number(),
						}),
					})
					.parse(event).snapshot.itemUid,
			).not.toBe(U.reward);
	}),
);
