import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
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
			f.stepFn();
			const after = f.engine.readCheckpointFn();
			expect(after.state.items).toEqual([
				twin,
			]);
			expect(after.state.jobs).toEqual([]);
			expect(after.state.currentPlaylistUid).toBe(U.ambient);
			expect(after.state.currentSpace).toBe(
				after.state.spaces.find(({ creatingDef }) => creatingDef === U.room2)?.id,
			);
		}),
);
it.effect("lets a later reset erase same-transaction Item output after explicit removal", () =>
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
		f.stepFn();
		expect(f.engine.readCheckpointFn().state.items).toEqual([]);
	}),
);
