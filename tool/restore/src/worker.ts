import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { Effect } from "effect";
import { openCycleFn } from "./cycle/fn/openCycleFn";
import { retryFn, settleFn, unblockFn } from "./cycle/fn/observeCycleFn";
import { openPairFx } from "./pair/fx/openPairFx";
import { ScenarioSchema } from "./scenario/schema/ScenarioSchema";
import type { ReplySchema } from "./worker/schema/ReplySchema";
import { RequestSchema } from "./worker/schema/RequestSchema";

const [scenarioFile, addon] = process.argv.slice(2);
assert.ok(scenarioFile && addon);
const scenario = ScenarioSchema.parse(JSON.parse(readFileSync(scenarioFile, "utf8")));
let cycles = 0;
let tick = 0;
const pair = await Effect.runPromise(
	openPairFx({
		scenario,
		addon,
		output: dirname(scenarioFile),
		positionFn: () => ({
			cycle: cycles + 1,
			tick,
		}),
	}),
);
let cycle: ReturnType<typeof openCycleFn> | undefined;
let blocked: ReturnType<typeof unblockFn> | undefined;
let witness: ReplySchema.Type["witness"];
let workJobs = 0;
let restores = 0;
let retries = 0;

process.once("disconnect", pair.freeFn);
process.on("message", (message: unknown) => {
	if (message === "finish") {
		pair.freeFn();
		process.exit(0);
	}
	const request = RequestSchema.parse(message);
	let tickMs: number | undefined;
	let measurement: ReplySchema.Type["measurement"];
	switch (request) {
		case "start":
			pair.commandFn("game.start", {});
			break;
		case "prepare": {
			tick = 0;
			cycle = openCycleFn(pair, scenario, cycles);
			blocked = undefined;
			break;
		}
		case "tick":
			tick++;
			tickMs = pair.tickFn();
			break;
		case "restore":
			assert.ok(cycle);
			measurement = pair.restoreFn();
			pair.boardFn(cycle.home);
			restores++;
			break;
		case "unblock":
			assert.ok(cycle);
			blocked = unblockFn(pair, cycle);
			break;
		case "retry":
			assert.ok(cycle && blocked);
			witness = retryFn(pair, cycle, blocked);
			retries++;
			break;
		case "finish-jobs":
			assert.ok(cycle);
			settleFn(pair, cycle, tick);
			workJobs += cycle.workJobs;
			break;
		case "finish-cycle":
			pair.checkpointFn();
			cycles++;
			break;
	}
	const { user, system } = process.cpuUsage();
	const { rss, heapUsed } = process.memoryUsage();
	const reply: ReplySchema.Type = {
		rssBytes: rss,
		heapUsedBytes: heapUsed,
		cpuMs: (user + system) / 1000,
		tickMs,
		cycles,
		commands: pair.commandsFn(),
		restores,
		retries,
		workJobs,
		measurement,
		witness,
	};
	process.send?.(reply);
});
