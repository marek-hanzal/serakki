// long-file: 360 lines; one IPC handler owns the checked phase order and confirmed workload counts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { TransportProbe } from "./coverage/constant/TransportProbe";
import { exerciseDeadlineFx } from "./coverage/fx/exerciseDeadlineFx";
import { exerciseOpeningFx } from "./coverage/fx/exerciseOpeningFx";
import { exercisePopulationFx } from "./coverage/fx/exercisePopulationFx";
import { exerciseReachFx } from "./coverage/fx/exerciseReachFx";
import { exerciseRoutingFx } from "./coverage/fx/exerciseRoutingFx";
import { exerciseTransportFx } from "./coverage/fx/exerciseTransportFx";
import { verifyAtmosphereFx } from "./coverage/fx/verifyAtmosphereFx";
import { verifyHintsFx } from "./coverage/fx/verifyHintsFx";
import { verifySpaceFx } from "./coverage/fx/verifySpaceFx";
import { recycleFx } from "./output/fx/recycleFx";
import { materialRaceFx } from "./production/fx/materialRaceFx";
import { produceFx } from "./production/fx/produceFx";
import { exerciseFx } from "./rollback/fx/exerciseFx";
import { ScenarioSchema } from "./scenario/schema/ScenarioSchema";
import { openFx } from "./session/fx/openFx";
import { growFx } from "./tree/fx/growFx";
import { retireFx } from "./tree/fx/retireFx";
import type { ReplySchema } from "./worker/schema/ReplySchema";
import { RequestSchema } from "./worker/schema/RequestSchema";
import { Uids } from "./world/constant/Uids";
import { startFx } from "./world/fx/startFx";

const [scenarioFile, addon] = process.argv.slice(2);
assert.ok(scenarioFile && addon);
const scenario = ScenarioSchema.parse(JSON.parse(readFileSync(scenarioFile, "utf8")));
const session = await Effect.runPromise(openFx(scenario, addon));
const tree = Effect.runSync(growFx(session, scenario.world));
const production = Effect.runSync(produceFx(session, scenario));
const rollback = Effect.runSync(exerciseFx(session, scenario));
const population = Effect.runSync(exercisePopulationFx(session, scenario.world));
const reach = Effect.runSync(exerciseReachFx(session));
const opening = Effect.runSync(exerciseOpeningFx(session));
let initial: CheckpointSchema.Type | undefined;
let startup: Effect.Success<ReturnType<typeof startFx>> | undefined;
let routing: Effect.Success<ReturnType<typeof exerciseRoutingFx>> | undefined;
let deadlines: Effect.Success<ReturnType<typeof exerciseDeadlineFx>> | undefined;
let transport: Effect.Success<ReturnType<typeof exerciseTransportFx>> | undefined;
let current: CheckpointSchema.Type | undefined;
let cycleTick: number | undefined;
let forgeJobs = 0;
let refineJobsBeforeMoves: number | undefined;
let materialRaceFirst: ReplySchema.Type["materialRaceFirst"];
let settleMaterialRaceFn: (() => void) | undefined;
let lastRollback: ReplySchema.Type["rollback"];
let world = {
	spaces: 0,
	items: 0,
	jobs: 0,
};
const activity = {
	startupChecks: 0,
	routingChecks: 0,
	deadlineChecks: 0,
	transportChecks: 0,
	materialRaces: 0,
	cycles: 0,
	inventories: 0,
	jobsStarted: 0,
	jobsCompleted: 0,
	jobsCanceled: 0,
	jobsDiscarded: 0,
	inputsConsumed: 0,
	jobOutputs: 0,
	moves: 0,
	merges: 0,
	relocations: 0,
	crossSpaceMoves: 0,
	recycled: 0,
	removedRoots: 0,
	resets: 0,
	rollbacks: 0,
	boardRollbacks: 0,
	boardPulses: 0,
	occupancyProbes: 0,
	populationBeforeMove: 0,
	populationAfterMove: 0,
	retries: 0,
	sameTickDiscarded: 0,
};
const recordFn = (checkpoint: CheckpointSchema.Type) => {
	const { spaces, items, jobs } = checkpoint.state;
	world = {
		spaces: spaces.length,
		items: items.length,
		jobs: jobs.length,
	};
	current = checkpoint;
};

process.once("disconnect", () => session.freeFn());
process.on("message", (message: unknown) => {
	if (message === "finish") {
		session.freeFn();
		process.exit(0);
	}
	const request = RequestSchema.parse(message);
	let tickMs: number | undefined;
	let advanceMs: number | undefined;
	switch (request) {
		case "start": {
			startup = Effect.runSync(startFx(session, scenario.world.globalSpaces));
			recordFn(startup.checkpoint);
			break;
		}
		case "start-return":
			assert.ok(startup);
			recordFn(startup.startReturnFn());
			activity.jobsStarted += 2;
			activity.jobsCompleted++;
			break;
		case "settle-start": {
			assert.ok(startup);
			initial = startup.settleFn();
			startup = undefined;
			activity.startupChecks++;
			activity.jobsCompleted++;
			recordFn(initial);
			break;
		}
		case "route":
			assert.ok(current);
			routing = Effect.runSync(exerciseRoutingFx(session, current));
			recordFn(routing.checkpoint);
			activity.jobsStarted += 4;
			break;
		case "settle-route":
			assert.ok(routing);
			recordFn(routing.settleFn());
			routing = undefined;
			activity.routingChecks++;
			activity.jobsCompleted += 3;
			activity.jobsDiscarded++;
			activity.jobOutputs++;
			activity.moves += 2;
			activity.resets += 3;
			break;
		case "deadline":
			assert.ok(current);
			deadlines = Effect.runSync(exerciseDeadlineFx(session, current));
			recordFn(deadlines.checkpoint);
			activity.jobsStarted++;
			break;
		case "before-deadline":
			assert.ok(deadlines);
			recordFn(deadlines.beforeFn());
			break;
		case "check-deadline":
			assert.ok(deadlines);
			recordFn(deadlines.firstFn());
			activity.jobsCompleted++;
			break;
		case "settle-deadline":
			assert.ok(deadlines);
			recordFn(deadlines.settleFn());
			deadlines = undefined;
			activity.deadlineChecks++;
			break;
		case "transport":
			assert.ok(current);
			transport = Effect.runSync(exerciseTransportFx(session, current));
			recordFn(transport.checkpoint);
			activity.jobsStarted++;
			break;
		case "advance":
			assert.ok(transport);
			advanceMs = session.advanceFn(TransportProbe.steps);
			break;
		case "settle-transport":
			assert.ok(transport);
			recordFn(transport.settleFn());
			transport = undefined;
			activity.transportChecks++;
			activity.inventories++;
			activity.jobsStarted++;
			activity.jobsCompleted += 2;
			activity.jobOutputs++;
			activity.moves++;
			activity.relocations += 3;
			activity.crossSpaceMoves += 3;
			activity.removedRoots++;
			activity.occupancyProbes += 2;
			break;
		case "seed":
			assert.ok(current);
			tree.seedFn(current);
			opening.seedFn(current);
			cycleTick = 0;
			refineJobsBeforeMoves = undefined;
			materialRaceFirst = undefined;
			break;
		case "open":
			tree.openFn();
			break;
		case "tick":
			if (cycleTick !== undefined) opening.beforeTickFn(cycleTick);
			tickMs = session.tickFn();
			if (cycleTick !== undefined) cycleTick++;
			break;
		case "observe": {
			assert.ok(cycleTick !== undefined);
			const checkpoint = session.observeFn();
			opening.verifyFn(checkpoint, cycleTick);
			if (cycleTick === 3) {
				activity.jobsStarted += 10;
				activity.jobsCompleted += 10;
				activity.inputsConsumed += 6;
				activity.moves += 2;
			}
			const { inventories, moves, merges } = tree.observeFn(checkpoint, cycleTick);
			recordFn(checkpoint);
			activity.inventories += inventories;
			activity.jobsStarted += inventories;
			activity.jobsCompleted += inventories;
			activity.moves += moves;
			activity.merges += merges;
			break;
		}
		case "forge": {
			assert.ok(current);
			opening.clearFn(current.state);
			activity.jobsStarted += 3;
			activity.jobsCanceled += 3;
			activity.inputsConsumed += 5;
			activity.moves += 3;
			activity.merges++;
			activity.relocations++;
			population.seedFn(current.state);
			reach.seedFn(current.state);
			const { jobs, cancellations } = production.forgeFn(current.state);
			forgeJobs = jobs;
			activity.jobsStarted += jobs;
			activity.jobsCanceled += cancellations;
			break;
		}
		case "refine": {
			const checkpoint = session.observeFn();
			const inventory = rollback.prepareFn(checkpoint.state);
			const {
				jobs,
				forgeOutputs,
				jobsBeforeMoves,
				materialRaceFirst: raceOrder,
			} = production.refineFn(checkpoint.state, activity.cycles, () => {
				population.moveFn(checkpoint.state, inventory);
				reach.moveFn(checkpoint.state);
			});
			refineJobsBeforeMoves = jobsBeforeMoves;
			materialRaceFirst = raceOrder;
			settleMaterialRaceFn = Effect.runSync(
				materialRaceFx(session, checkpoint.state.spaces, materialRaceFirst),
			);
			activity.populationBeforeMove++;
			recordFn(checkpoint);
			activity.inputsConsumed += forgeJobs + 1;
			activity.jobsCompleted += jobs;
			activity.jobsStarted += jobs + 1;
			activity.jobOutputs += forgeOutputs;
			activity.relocations++;
			activity.crossSpaceMoves++;
			break;
		}
		case "recycle": {
			assert.ok(settleMaterialRaceFn);
			settleMaterialRaceFn();
			settleMaterialRaceFn = undefined;
			activity.materialRaces++;
			activity.occupancyProbes += 2;
			activity.resets += 2;
			const checkpoint = session.observeFn();
			population.verifyMoveFn(checkpoint.state);
			reach.verifyMoveFn(checkpoint.state);
			Effect.runSync(verifySpaceFx(session, checkpoint.state, Uids.reachBoard));
			activity.populationAfterMove++;
			const refined = production.verifyRefinedFn(checkpoint.state);
			recordFn(checkpoint);
			const result = Effect.runSync(recycleFx(session, scenario.world, checkpoint.state));
			activity.inputsConsumed += refined;
			activity.jobsCompleted += refined + 1;
			activity.jobOutputs += refined + 1;
			activity.relocations += result.relocations + 2;
			activity.crossSpaceMoves += result.crossSpace + 1;
			activity.recycled += result.recycled;
			break;
		}
		case "arm": {
			assert.ok(current);
			const { checkpoint, jobs, inputs } = rollback.armFn(current);
			recordFn(checkpoint);
			activity.jobsStarted += jobs;
			activity.inputsConsumed += inputs;
			break;
		}
		case "unblock": {
			const { checkpoint, restoredBoards, boardPulses, probes } = Effect.runSync(
				rollback.unblockFx(),
			);
			Effect.runSync(verifySpaceFx(session, checkpoint.state, Uids.reachBoard));
			Effect.runSync(verifyAtmosphereFx(checkpoint.state, 1));
			Effect.runSync(verifyHintsFx(session, checkpoint.state));
			recordFn(checkpoint);
			activity.rollbacks++;
			activity.boardRollbacks += restoredBoards;
			activity.boardPulses += boardPulses;
			activity.occupancyProbes += probes;
			break;
		}
		case "retry": {
			const { checkpoint, discarded, witness } = rollback.verifyRetryFn();
			Effect.runSync(verifySpaceFx(session, checkpoint.state, Uids.compactBoard));
			Effect.runSync(verifyAtmosphereFx(checkpoint.state, 2));
			Effect.runSync(verifyHintsFx(session, checkpoint.state));
			recordFn(checkpoint);
			lastRollback = witness;
			activity.retries++;
			activity.jobsCompleted++;
			activity.jobOutputs++;
			activity.sameTickDiscarded++;
			activity.jobsDiscarded += discarded;
			break;
		}
		case "restore":
			recordFn(session.restoreFn());
			break;
		case "retire": {
			assert.ok(current && initial);
			const result = Effect.runSync(retireFx(session, current, initial));
			recordFn(result.checkpoint);
			activity.jobsDiscarded += result.discarded;
			activity.removedRoots += result.removals;
			activity.resets += result.resets;
			activity.cycles++;
			break;
		}
	}
	const { user, system } = process.cpuUsage();
	const { rss, heapUsed } = process.memoryUsage();
	const reply: ReplySchema.Type = {
		rssBytes: rss,
		cpuMs: (user + system) / 1000,
		heapUsedBytes: heapUsed,
		tickMs,
		advanceMs,
		refineJobsBeforeMoves,
		materialRaceFirst,
		world,
		rollback: lastRollback,
		counts: {
			...activity,
			...opening.statsFn(),
			...session.statsFn(),
		},
	};
	process.send?.(reply);
});
