import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import type { Session } from "../../session/type/Session";
import { Uids } from "../../world/constant/Uids";
import { HasCounterProbe } from "../constant/HasCounterProbe";
import { PopulationProbe } from "../constant/PopulationProbe";
import { creditPopulationFn } from "../fn/creditPopulationFn";

type State = CheckpointSchema.Type["state"];
type Item = State["items"][number];

/** The Forge and Refine Ticks sample both ends of a real move into the Inventory due for teardown. */
export const exercisePopulationFx = (
	session: Session,
	{ width, height }: ScenarioSchema.Type["world"],
) =>
	Effect.sync(() => {
		let markers:
			| {
					stationary: Item;
					moving: Item;
					companion: Item;
			  }
			| undefined;
		const verifyFn = (state: State, before: Item, phase: keyof typeof PopulationProbe.expected) => {
			const after = state.items.find(({ id }) => id === before.id);
			const credited = creditPopulationFn(before, after, phase);
			assert.ok(after && credited, `Expected marker ${before.id} to pulse at ${phase}.`);
			assert.deepEqual(
				after,
				credited.item,
				`Wrong population Outcomes for marker ${before.id} at ${phase}.`,
			);
			return after;
		};
		return {
			seedFn: (state: State) => {
				const board = state.spaces.find(({ creatingDef }) => creatingDef === Uids.coverageBoard);
				assert.ok(board);
				const stationary = session.spawnFn(Uids.populationMarker, {
					space: board.id,
					position: {
						x: 1,
						y: 0,
					},
				});
				const moving = session.spawnFn(Uids.populationMarker, {
					space: board.id,
					position: {
						x: 2,
						y: 0,
					},
				});
				const companion = session.spawnFn(Uids.populationCompanion, {
					space: board.id,
					position: {
						x: 3,
						y: 0,
					},
				});
				for (const { uid, present } of HasCounterProbe.targets)
					assert.equal(companion.counters?.[uid]?.value, present ? undefined : 0);
				for (const marker of [
					stationary,
					moving,
				]) {
					for (const { counterUid } of PopulationProbe.ranges)
						assert.equal(marker.counters?.[counterUid]?.value, 0);
					assert.equal(marker.schedule?.[Uids.populationInterval]?.remainingMs, SimulationStepMs);
				}
				markers = {
					stationary,
					moving,
					companion,
				};
			},
			moveFn: (state: State, inventory: number) => {
				assert.ok(markers);
				const stationary = verifyFn(state, markers.stationary, "beforeMove");
				const moving = verifyFn(state, markers.moving, "beforeMove");
				const occupied = new Set(
					state.items
						.filter(({ location }) => location.space === inventory)
						.map(({ location: { position } }) => position.y * width + position.x),
				);
				let cell = 0;
				while (occupied.has(cell)) cell++;
				assert.ok(
					cell < width * height,
					"The rollback Inventory needs a free cell for the marker.",
				);
				const location = {
					space: inventory,
					position: {
						x: cell % width,
						y: Math.floor(cell / width),
					},
				};
				session.moveFn(moving, location);
				markers = {
					stationary,
					companion: markers.companion,
					moving: {
						...moving,
						location,
					},
				};
			},
			verifyMoveFn: (state: State) => {
				assert.ok(markers);
				verifyFn(state, markers.stationary, "stationary");
				verifyFn(state, markers.moving, "inventory");
				const { companion } = markers;
				assert.deepEqual(
					state.items.find(({ id }) => id === companion.id),
					companion,
				);
				markers = undefined;
			},
		};
	});
