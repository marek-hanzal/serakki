import assert from "node:assert/strict";
import { Effect } from "effect";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { NestedInventoryBenchmarkScenario as scenario } from "~benchmark/constant/NestedInventoryBenchmarkScenario";
import { summarizeEngineBenchmarkFn } from "~benchmark/fn/summarizeEngineBenchmarkFn";
import { openEngineBenchmarkWorldFx } from "~benchmark/fx/openEngineBenchmarkWorldFx";

const containers = new Map<
	number,
	{
		readonly openUid: number;
		readonly spaceUid: number;
	}
>(
	[
		scenario.crate,
		scenario.stack,
		scenario.bin,
		scenario.tray,
	].map((owner) => [
		owner.itemUid,
		owner,
	]),
);

const readPulsesFn = (state: CheckpointSchema.Type["state"]) =>
	new Map(
		state.items
			.filter(({ itemUid }) => itemUid === scenario.workerUid)
			.map((item) => [
				item.id,
				item.counters?.[scenario.pulseCounterUid]?.value,
			]),
	);

/** Grow through Open recipes, observe the loaded World, then retire each global Board's roots. */
export const runNestedInventoryBenchmarkFx = (
	config: GameConfigSchema.Type,
	binding: EngineBinding,
) =>
	Effect.gen(function* () {
		const core = readCoreGameConfigFn(prepareGameConfigFn(config));
		const { startGameFn, startJobFn, checkpointFn, measureTickFn, contextFn } =
			yield* openEngineBenchmarkWorldFx(binding, core);
		startGameFn();
		let checkpoint = checkpointFn();
		const initial = checkpoint.state;
		const roots = initial.items.filter(({ itemUid }) => itemUid === scenario.crate.itemUid);
		assert.equal(initial.spaces.length, scenario.globalSpaces);
		assert.equal(initial.items.length, 2 * scenario.globalSpaces * scenario.ownersPerGlobal);
		assert.equal(roots.length, initial.items.length / 2);
		assert.ok(
			initial.spaces.every(({ ownerId }) => ownerId === 0),
			"Game start opened an Inventory",
		);

		const boardSizes = new Map(
			core.spaces.map(({ uid, board }) => [
				uid,
				board.length,
			]),
		);
		let frontier = new Map(
			initial.spaces.map(({ id }) => [
				id,
				id,
			]),
		);
		const parentsByOwner = new Map<number, number>();
		const creation: number[] = [];
		for (let depth = 1; depth <= scenario.depth; depth++) {
			const pending = new Map<
				number,
				{
					openUid: number;
					spaceUid: number;
					global: number;
				}
			>();
			let itemCount = checkpoint.state.items.length;
			for (const { id, itemUid, location } of checkpoint.state.items) {
				const global = frontier.get(location.space);
				const owner = containers.get(itemUid);
				if (global === undefined || owner === undefined) continue;
				const size = boardSizes.get(owner.spaceUid);
				assert.ok(size !== undefined, `Missing Inventory definition ${owner.spaceUid}`);
				pending.set(id, {
					...owner,
					global,
				});
				parentsByOwner.set(id, location.space);
				itemCount += size;
			}
			const spaceCount = checkpoint.state.spaces.length + pending.size;
			assert.ok(pending.size > 0, `No Inventory owners at depth ${depth}`);
			assert.ok(
				spaceCount - initial.spaces.length <= scenario.maxInventories,
				`Inventory budget exceeded at depth ${depth}`,
			);
			assert.ok(itemCount <= scenario.maxItems, `Item budget exceeded at depth ${depth}`);
			for (const [owner, { openUid }] of pending) startJobFn(owner, openUid);
			creation.push(measureTickFn());
			const next = checkpointFn();
			assert.equal(next.state.jobs.length, 0, `Open jobs did not settle at depth ${depth}`);
			assert.equal(
				next.state.spaces.length,
				spaceCount,
				`Unexpected Space count at depth ${depth}`,
			);
			assert.equal(next.state.items.length, itemCount, `Unexpected Item count at depth ${depth}`);
			frontier = new Map();
			for (const { id, ownerId, creatingDef, activeDef } of next.state.spaces) {
				if (id <= checkpoint.identityCursor) continue;
				const planned = pending.get(ownerId);
				assert.ok(planned, `Unexpected owner ${ownerId} at depth ${depth}`);
				assert.equal(creatingDef, planned.spaceUid);
				assert.equal(activeDef, planned.spaceUid);
				frontier.set(id, planned.global);
				pending.delete(ownerId);
			}
			assert.equal(pending.size, 0, `Missing Inventory at depth ${depth}`);
			checkpoint = next;
		}

		const { state } = checkpoint;
		for (const { id, location } of state.items) {
			const parent = parentsByOwner.get(id);
			if (parent === undefined) continue;
			assert.equal(location.space, parent, `Inventory owner ${id} moved out of its parent Space`);
			parentsByOwner.delete(id);
		}
		assert.equal(parentsByOwner.size, 0, "Inventory owners disappeared during growth");
		const inventories = state.spaces.length - initial.spaces.length;
		const viewedGlobal = frontier.get(state.currentSpace);
		assert.ok(viewedGlobal !== undefined, "The deepest wave did not leave an Inventory open");
		const deepStacks = new Set(
			state.spaces
				.filter(
					({ id, creatingDef }) => frontier.has(id) && creatingDef === scenario.stack.spaceUid,
				)
				.map(({ id }) => id),
		);
		const workers = state.items.filter(
			({ itemUid, location }) => itemUid === scenario.workerUid && deepStacks.has(location.space),
		);
		assert.equal(workers.length, roots.length, "Expected one deepest worker per root crate");
		for (const { id } of workers) startJobFn(id, scenario.workUid);
		yield* Effect.scoped(openEngineBenchmarkWorldFx(binding, core, checkpointFn()));

		for (let tick = 0; tick < scenario.warmupTicks; tick++) measureTickFn();
		const before = readPulsesFn(checkpointFn().state);
		const steady = Array.from(
			{
				length: scenario.steadyTicks,
			},
			() => measureTickFn(),
		);
		const loaded = checkpointFn().state;
		const after = readPulsesFn(loaded);
		assert.equal(before.size, inventories, "Expected one pulsing worker per Inventory");
		assert.equal(after.size, before.size);
		for (const [id, pulses] of before) {
			assert.ok(pulses !== undefined, `Missing pulse Counter on worker ${id}`);
			assert.equal(
				after.get(id),
				pulses + steady.length / scenario.pulseEveryTicks,
				`Missed pulse on worker ${id}`,
			);
		}
		assert.equal(loaded.items.length, state.items.length);
		assert.equal(loaded.spaces.length, state.spaces.length);
		assert.equal(loaded.currentSpace, state.currentSpace);
		assert.deepEqual(
			new Set(loaded.jobs.map(({ ownerItemId }) => ownerItemId)),
			new Set(workers.map(({ id }) => id)),
			"Missing live work before destruction",
		);

		// Retire the viewed Inventory's global cohort first, while the player is still inside it.
		const destruction: number[] = [];
		const globals = [
			viewedGlobal,
			...initial.spaces.map(({ id }) => id).filter((id) => id !== viewedGlobal),
		];
		const cargo = initial.items.filter(({ itemUid }) => itemUid === scenario.cargoUid);
		const inventoriesPerGlobal = inventories / globals.length;
		const itemsPerGlobal = (loaded.items.length - cargo.length) / globals.length;
		for (const [index, global] of globals.entries()) {
			const cohort = roots.filter(({ location }) => location.space === global);
			assert.equal(cohort.length, scenario.ownersPerGlobal);
			for (const { id } of cohort) startJobFn(id, scenario.discardUid);
			destruction.push(measureTickFn());
			const { session, population } = contextFn();
			const remaining = globals.length - index - 1;
			assert.deepEqual(
				population,
				{
					initializedSpaces: globals.length + remaining * inventoriesPerGlobal,
					items: cargo.length + remaining * itemsPerGlobal,
					jobs: remaining * scenario.ownersPerGlobal,
				},
				`Incomplete cascade in global Space ${global}`,
			);
			assert.equal(
				session.currentSpace,
				initial.currentSpace,
				"Destroyed view did not return home",
			);
		}
		const cleaned = checkpointFn();
		assert.deepEqual(cleaned.state.spaces, initial.spaces, "Inventory Space survived destruction");
		assert.deepEqual(
			cleaned.state.items,
			cargo,
			"Cascade did not preserve exactly the global cargo",
		);
		assert.equal(cleaned.state.jobs.length, 0, "A Job survived its Inventory");
		assert.equal(cleaned.state.currentSpace, initial.currentSpace);
		assert.equal(
			cleaned.state.previousSpace,
			undefined,
			"A destroyed Inventory remained in navigation history",
		);
		yield* Effect.scoped(openEngineBenchmarkWorldFx(binding, core, cleaned));

		return {
			world: {
				globals: globals.length,
				roots: roots.length,
				depth: creation.length,
				inventories,
				items: state.items.length,
				jobs: loaded.jobs.length,
			},
			create: summarizeEngineBenchmarkFn(creation),
			steady: summarizeEngineBenchmarkFn(steady),
			destroy: summarizeEngineBenchmarkFn(destruction),
		};
	});
