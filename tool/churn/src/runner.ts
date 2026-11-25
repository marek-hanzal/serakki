import assert from "node:assert/strict";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Effect } from "effect";
import { prepareRunFx } from "../../engine-run/src/run/fx/prepareRunFx";
import { CoverageSources } from "./coverage/constant/CoverageSources";
import { reportCoverageFx } from "./coverage/fx/reportCoverageFx";
import { runChurnFx } from "./run/fx/runChurnFx";
import { ScenarioSchema } from "./scenario/schema/ScenarioSchema";

const [scenarioPath] = process.argv.slice(2);
assert.ok(scenarioPath, "Choose a scenario JSON file.");
const authored = ScenarioSchema.parse(JSON.parse(readFileSync(scenarioPath, "utf8")));
const instrumented = process.env.SERAKKI_CHURN_COVERAGE === "1";
assert.ok(
	!instrumented || (process.platform === "win32" && !authored.profile),
	"Branch coverage uses the instrumented Windows addon. Select CPU profiling in a separate run.",
);
// Finishing a cycle allows LLVM to write the profile at worker exit.
const scenario = instrumented
	? {
			...authored,
			cycles: authored.cycles ?? authored.restoreAtCycle ?? 1,
			restoreAtCycle: authored.restoreAtCycle ?? authored.cycles ?? 1,
		}
	: authored;
const run = await Effect.runPromise(
	prepareRunFx({
		kind: "churn",
		scenarioPath,
		scenario,
		profile: scenario.profile,
	}),
);
const branchProfile = instrumented ? join(run.output, "engine.profraw") : undefined;
if (instrumented) {
	for (const { source, snapshot } of CoverageSources)
		copyFileSync(new URL(`../../../${source}`, import.meta.url), join(run.output, snapshot));
}
const result = await Effect.runPromise(
	runChurnFx({
		scenario,
		...run,
		branchProfile,
	}),
);
const coverage = await Effect.runPromise(
	reportCoverageFx({
		...run,
		branchProfile,
		counts: result.counts,
		restoreAtCycle: scenario.restoreAtCycle,
	}),
);
writeFileSync(
	join(run.output, "summary.json"),
	JSON.stringify(
		{
			...result,
			coverage,
		},
		null,
		2,
	) + "\n",
);
const checked = coverage.paths.filter(({ checks }) => checks > 0).length;
const covered = coverage.paths.filter(({ covered }) => covered).length;
const total = coverage.paths.length;
console.log(
	`Coverage ${coverage.status} · ${checked}/${total} state paths` +
		(instrumented ? ` · ${covered}/${total} native paths` : ""),
);
if (coverage.missing.length > 0) console.error(`Missing ${coverage.missing.join(", ")}`);
if (coverage.error) console.error(coverage.error);
if (result.kind === "interrupted") process.exitCode = 130;
else if (
	coverage.status === "incomplete" ||
	(result.kind !== "completed" && result.kind !== "wall-limit")
)
	process.exitCode = 1;
