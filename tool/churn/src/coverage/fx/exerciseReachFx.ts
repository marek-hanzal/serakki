import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { PatternProbe } from "../constant/PatternProbe";
import { ReachProbe } from "../constant/ReachProbe";
import { creditReachFn } from "../fn/creditReachFn";

type State = CheckpointSchema.Type["state"];
type Item = State["items"][number];
type Layout = [
	probe: Item,
	marker: Item,
	companion: Item,
	outsider: Item,
	distant: Item,
	nextRow: Item,
];

/** The two production Ticks sample a same-Board move while its total population stays fixed. */
export const exerciseReachFx = (session: Session) =>
	Effect.sync(() => {
		let layout: Layout | undefined;
		const verifyFn = (state: State, before: Layout, phase: "beforeMove" | "afterMove") => {
			const [previousProbe, expectedMarker, ...unchanged] = before;
			const items = state.items.filter(
				({ location }) => location.space === previousProbe.location.space,
			);
			const [probe, marker] = items;
			const checked = creditReachFn(previousProbe, probe, phase);
			assert.ok(probe && marker && checked, `Reach probe must pulse at ${phase}.`);
			if (phase === "afterMove") assert.ok(marker.revision > expectedMarker.revision);
			assert.deepEqual(
				items,
				[
					checked.item,
					{
						...expectedMarker,
						revision: phase === "afterMove" ? marker.revision : expectedMarker.revision,
					},
					...unchanged,
				],
				`Wrong layout or spatial Outcomes at ${phase}.`,
			);
			return probe;
		};
		return {
			seedFn: (state: State) => {
				const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.reachBoard);
				assert.ok(board);
				const spawnFn = (itemUid: number, position: BoardLocationSchema.Type["position"]) =>
					session.spawnFn(itemUid, {
						space: board.id,
						position,
					});
				const probe = spawnFn(Uids.reachProbe, ReachProbe.origin);
				for (const { counterUid } of [
					...ReachProbe.ranges,
					...PatternProbe.gates,
				])
					assert.equal(probe.counters?.[counterUid]?.value, 0);
				assert.equal(probe.schedule?.[Uids.reachInterval]?.remainingMs, SimulationStepMs);
				layout = [
					probe,
					spawnFn(Uids.reachMarker, ReachProbe.adjacent),
					spawnFn(Uids.reachCompanion, ReachProbe.companion),
					spawnFn(Uids.target, ReachProbe.outsider),
					spawnFn(Uids.reachMarker, ReachProbe.distant),
					spawnFn(Uids.resetMarker, ReachProbe.nextRow),
				];
			},
			moveFn: (state: State) => {
				assert.ok(layout);
				const probe = verifyFn(state, layout, "beforeMove");
				const [, marker, ...unchanged] = layout;
				const location = {
					space: marker.location.space,
					position: ReachProbe.outer,
				};
				session.moveFn(marker, location);
				layout = [
					probe,
					{
						...marker,
						location,
					},
					...unchanged,
				];
			},
			verifyMoveFn: (state: State) => {
				assert.ok(layout);
				verifyFn(state, layout, "afterMove");
				layout = undefined;
			},
		};
	});
