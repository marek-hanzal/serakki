import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Effect } from "effect";
import { prepareRunFx } from "../../engine-run/src/run/fx/prepareRunFx";
import { runSaturationFx } from "./run/fx/runSaturationFx";
import { ScenarioSchema } from "./scenario/schema/ScenarioSchema";

const [scenarioPath] = process.argv.slice(2);
assert.ok(scenarioPath, "Choose a scenario JSON file.");
const scenario = ScenarioSchema.parse(JSON.parse(readFileSync(scenarioPath, "utf8")));
const run = await Effect.runPromise(
	prepareRunFx({
		kind: "saturation",
		scenarioPath,
		scenario,
		profile: scenario.profile !== undefined,
	}),
);

const { reason, profileError } = await Effect.runPromise(
	runSaturationFx({
		scenario,
		...run,
	}),
);
if (reason === "interrupted") process.exitCode = 130;
else if (
	profileError !== undefined ||
	(reason !== "tick-limit" && reason !== "rss-limit" && reason !== "wall-limit")
)
	process.exitCode = 1;
