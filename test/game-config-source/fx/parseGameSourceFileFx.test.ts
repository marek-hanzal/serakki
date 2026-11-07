import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { parseGameSourceFileFx } from "~/game-config-source/fx/parseGameSourceFileFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

describe("parseGameSourceFileFx", () => {
	it("projects the complete snapshot into compiler identity without authoring metadata", () => {
		const config = studioTestPayload.config;
		const result = Effect.runSync(
			parseGameSourceFileFx({
				path: "/project/project.json",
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

	it("rejects Counter, Reaction and Interval identities that would lose their state on reload", () => {
		const config = studioTestPayload.config;
		const item = config.items.water;
		const space = config.spaces[0];
		if (item === undefined || space === undefined)
			throw new Error("Expected a populated Board.");

		const createReactionFn = (lineUid: string) => ({
			uid: "__proto__",
			title: "Watch",
			conditionUid: "condition:daytime",
			lines: [
				{
					uid: lineUid,
					title: "Observe",
					input: [],
					weight: 1,
				},
			],
		});
		const water = {
			...item,
			interval: [
				{
					uid: "__proto__",
					intervalMs: 100,
					lines: [],
				},
			],
			counters: [
				{
					uid: "__proto__",
					title: "Energy",
					initial: 1,
					min: 0,
				},
			],
			reactions: [
				createReactionFn("line:observe-item"),
			],
		};
		const initial = {
			...space,
			interval: [
				{
					uid: "__proto__",
					intervalMs: 100,
					lines: [],
				},
			],
			conditions: item.conditions,
			reactions: [
				createReactionFn("line:observe-space"),
			],
		};
		const result = Effect.runSync(
			parseGameSourceFileFx({
				path: "/project/project.json",
				source: JSON.stringify({
					serakki: SerakkiAppVersion,
					revision: 0,
					version: {
						major: 1,
						minor: 0,
					},
					config: {
						...config,
						items: {
							water,
						},
						spaces: [
							initial,
						],
					},
					resources: [],
					notes: {},
				}),
			}),
		);

		expect(result.project).toBeUndefined();
		expect(result.source).toBeUndefined();
		const code = DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid;
		expect(
			result.diagnostics.map(({ code, path }) => `${code} ${path.join(".")}`).sort(),
		).toEqual([
			`${code} config.items.water.counters.0.uid`,
			`${code} config.items.water.interval.0.uid`,
			`${code} config.items.water.reactions.0.uid`,
			`${code} config.spaces.0.interval.0.uid`,
			`${code} config.spaces.0.reactions.0.uid`,
		]);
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
