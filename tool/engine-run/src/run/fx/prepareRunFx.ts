import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";

/** Freezes the scenario and native image so a long run keeps its original inputs. */
export const prepareRunFx = ({
	kind,
	scenarioPath,
	scenario,
	profile,
}: {
	kind: string;
	scenarioPath: string;
	scenario: unknown;
	profile: boolean;
}) =>
	Effect.sync(() => {
		const sourceAddon = profile ? process.env.SERAKKI_ENGINE_PROFILE : process.env.SERAKKI_ENGINE;
		assert.ok(sourceAddon, "Build the addon for the selected scenario.");
		const symbols = resolve(sourceAddon).replace(/\.node$/iu, ".pdb");
		if (profile) {
			assert.equal(process.platform, "win32", "The CPU profile uses Windows Performance Recorder.");
			assert.ok(
				symbols !== resolve(sourceAddon) && existsSync(symbols),
				"Run profile-native to build the addon and PDB.",
			);
		}
		const runId = `${new Date().toISOString().replaceAll(":", "-")}-${process.pid}`;
		const root = fileURLToPath(new URL("../../../../../", import.meta.url));
		const checkoutRevision = existsSync(join(root, ".git"))
			? execFileSync(
					"git",
					[
						"rev-parse",
						"HEAD",
					],
					{
						cwd: root,
						encoding: "utf8",
					},
				).trim()
			: undefined;
		const output = join(root, ".out", kind, runId);
		mkdirSync(output, {
			recursive: true,
		});
		const scenarioFile = join(output, "scenario.json");
		writeFileSync(scenarioFile, JSON.stringify(scenario, null, 2) + "\n");
		const addon = join(output, "serakki-engine.node");
		copyFileSync(sourceAddon, addon);
		const copiedSymbols = join(output, "serakki-engine.pdb");
		if (profile) copyFileSync(symbols, copiedSymbols);
		writeFileSync(
			join(output, "run.json"),
			JSON.stringify(
				{
					scenario: resolve(scenarioPath),
					checkoutRevision,
					sourceRevision: process.env.SERAKKI_SOURCE_REVISION,
					engineSha256: createHash("sha256").update(readFileSync(addon)).digest("hex"),
					symbolsSha256: profile
						? createHash("sha256").update(readFileSync(copiedSymbols)).digest("hex")
						: undefined,
					node: process.version,
					platform: process.platform,
					arch: process.arch,
				},
				null,
				2,
			) + "\n",
		);
		return {
			scenarioFile,
			addon,
			output,
		};
	});
