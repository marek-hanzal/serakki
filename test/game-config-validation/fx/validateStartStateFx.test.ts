import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { validateStartStateFx } from "~/game-config-validation/fx/validateStartStateFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";

const provenance = {
	start: "start.json",
	items: {},
};

describe("validateStartStateFx", () => {
	it("rejects conflicting board locations", () => {
		const config = {
			...startTestConfig,
			spaces: [
				{
					ruleSets: [],
					conditions: [],
					lines: [],
					atmosphereUid: "atmosphere:default",
					mask: [],
					uid: "invalid",
					title: "Invalid",
					width: 2,
					height: 2,
					board: [
						{
							itemUid: "tree",
							x: 0,
							y: 0,
						},
						{
							itemUid: "tree",
							x: 0,
							y: 0,
						},
					],
				},
			],
			start: {
				time: 720,
				currentSpaceUid: "invalid",
				initialSpaceUids: [
					"invalid",
				],
			},
		};
		const diagnostics = Effect.runSync(
			validateStartStateFx({
				config: prepareGameConfigFn(config),
				provenance: prepareGameSourceProvenanceFn(provenance),
			}),
		);

		expect(diagnostics).toEqual([
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.StartInvalid,
				failureTag: "RuntimeInvalidError",
				path: [
					"start",
				],
				source: "start.json",
			}),
		]);
	});
});
