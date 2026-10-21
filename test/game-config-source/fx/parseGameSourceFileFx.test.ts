import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { parseGameSourceFileFx } from "~/game-config-source/fx/parseGameSourceFileFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

describe("parseGameSourceFileFx", () => {
	it("projects the complete snapshot into compiler identity without authoring metadata", () => {
		const config = studioTestPayload.config;
		const result = Effect.runSync(
			parseGameSourceFileFx({
				path: "/project/project.json",
				relative: "project.json",
				source: JSON.stringify({
					serakki: SerakkiAppVersion,
					revision: 4,
					resources: [],
					notes: {},
					version: {
						major: 4,
						minor: 2,
						suffix: "preview.1",
					},
					config,
				}),
			}),
		);

		expect(result.diagnostics).toEqual([]);
		expect(result.projectIdentity).toEqual({
			packageId: config.meta.id,
			version: "4.2-preview.1",
		});
		expect(result.source?.value).not.toHaveProperty("version");
	});
	it("keeps writer admission major-only for complete snapshots", () => {
		const major = Number(SerakkiAppVersion.split(".")[0]);
		for (const serakki of [
			`${major}.0.0`,
			`${major}.999.999-preview.1`,
			`${major + 1}.0.0`,
		]) {
			const result = Effect.runSync(
				parseGameSourceFileFx({
					path: "/project/project.json",
					relative: "project.json",
					source: JSON.stringify({
						serakki,
						revision: 0,
						version: {
							major: 1,
							minor: 0,
						},
						config: studioTestPayload.config,
						resources: [],
						notes: {},
					}),
				}),
			);
			if (serakki.startsWith(`${major}.`)) {
				expect(result.diagnostics).toEqual([]);
				expect(result.project).toBeDefined();
			} else {
				expect(result.project).toBeUndefined();
				expect(result.diagnostics).toEqual([
					expect.objectContaining({
						path: [
							"serakki",
						],
						issueCode: "serakki-version-incompatible",
					}),
				]);
			}
		}
	});
});
