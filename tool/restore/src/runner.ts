import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Effect } from "effect";
import { prepareRunFx } from "../../engine-run/src/run/fx/prepareRunFx";
import { runRestoreFx } from "./run/fx/runRestoreFx";
import { ScenarioSchema } from "./scenario/schema/ScenarioSchema";

const [scenarioPath] = process.argv.slice(2);
assert.ok(scenarioPath, "Choose a scenario JSON file.");
const scenario = ScenarioSchema.parse(JSON.parse(readFileSync(scenarioPath, "utf8")));
const run = await Effect.runPromise(
	prepareRunFx({
		kind: "restore",
		scenarioPath,
		scenario,
		profile: scenario.profile,
	}),
);
const reason = await Effect.runPromise(
	runRestoreFx({
		scenario,
		...run,
	}),
);
if (reason === "interrupted") process.exitCode = 130;
else if (reason !== "completed" && reason !== "wall-limit") process.exitCode = 1;
