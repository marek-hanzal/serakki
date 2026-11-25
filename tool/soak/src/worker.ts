import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { openWorldFx } from "../../engine-run/src/world/fx/openWorldFx";
import { ScenarioSchema } from "./scenario/schema/ScenarioSchema";
import type { ReplySchema } from "./worker/schema/ReplySchema";

const [scenarioFile, addon] = process.argv.slice(2);
assert.ok(scenarioFile && addon);
const scenario = ScenarioSchema.parse(JSON.parse(readFileSync(scenarioFile, "utf8")));
const { binding, engine, fixture, readInstancesFn } = await Effect.runPromise(
	openWorldFx(scenario.world, scenario.seed, addon),
);
const start = binding.encodeFn({
	op: Skb3.Command["game.start"],
	payload: {},
});
const tick = binding.encodeFn({
	op: Skb3.Command["simulation.advance"],
	payload: {
		steps: 1,
	},
});
const admitReplyFn = (bytes: Uint8Array) => {
	const { outcome } = NativeCommandReplySchema.parse(binding.decodeFn(bytes));
	if (outcome.kind === "error") throw new Error(JSON.stringify(outcome.error));
	return outcome.result;
};

/* The fixture has one holder per live Board and only one other Item definition.
 * Read its population one Board at a time to bound the size of each reply. */
const readPopulationFn = () => {
	const holders = readInstancesFn({
		itemUid: fixture.holderUid,
	});
	const boards = new Set(holders.map(({ location }) => location.space));
	assert.equal(boards.size, scenario.world.globalSpaces);
	assert.equal(holders.length, boards.size);
	let items = holders.length;
	let lastWorker:
		| {
				itemId: number;
				space: number;
		  }
		| undefined;
	for (const space of boards) {
		const workers = readInstancesFn({
			space,
			itemUid: fixture.workerUid,
		});
		assert.equal(workers.length, scenario.world.itemsPerSpace);
		const [first] = workers;
		assert.ok(first);
		lastWorker = {
			itemId: first.itemId,
			space,
		};
		items += workers.length;
	}
	assert.ok(lastWorker);
	return {
		world: {
			spaces: boards.size,
			items,
		},
		lastWorker,
	};
};

// Observe one worker outside the viewed Board when the world has several Boards.
let witness:
	| {
			itemId: number;
			space: number;
	  }
	| undefined;
const readSampleFn = () => {
	assert.ok(witness);
	const [item] = readInstancesFn({
		itemIds: [
			witness.itemId,
		],
	});
	assert.equal(item?.itemUid, fixture.workerUid, "The pulse witness must remain live.");
	assert.equal(item.location.space, witness.space, "The pulse witness must remain on its Board.");
	const { heapUsed, external } = process.memoryUsage();
	return {
		revision: item.revision,
		heapUsedBytes: heapUsed,
		externalBytes: external,
	};
};

process.once("disconnect", () => {
	engine.free();
});
process.on("message", (request: unknown) => {
	let details: Omit<ReplySchema.Type, "rssBytes" | "cpuMs"> = {};
	switch (request) {
		case "start": {
			admitReplyFn(engine.command(start));
			const { world, lastWorker } = readPopulationFn();
			witness = lastWorker;
			details = {
				world,
				sample: readSampleFn(),
			};
			break;
		}
		case "tick": {
			const started = performance.now();
			const reply = engine.command(tick);
			const tickMs = performance.now() - started;
			assert.equal(admitReplyFn(reply), SimulationStepMs);
			details = {
				tickMs,
			};
			break;
		}
		case "sample":
			details = {
				sample: readSampleFn(),
			};
			break;
		case "verify":
			details = {
				world: readPopulationFn().world,
			};
			break;
		case "finish":
			engine.free();
			process.exit(0);
		default:
			throw new Error("Unknown soak worker request.");
	}
	const { user, system } = process.cpuUsage();
	const reply: ReplySchema.Type = {
		...details,
		rssBytes: process.memoryUsage.rss(),
		cpuMs: (user + system) / 1000,
	};
	process.send?.(reply);
});
