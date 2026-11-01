import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourceFx } from "~/game-config-compiler/fx/compileGameSourceFx";
import type { GameSourceFile } from "~/game-config-source/type/GameSourceFile";
import { createRootSource } from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";

const compile = (source: GameSourceFile | undefined) =>
	Effect.runPromise(compileGameSourceFx(source));

describe("compileGameSourceFx", () => {
	it("blocks builds when the selected initial Space is not initialized at startup", async () => {
		const root = createRootSource({
			start: {
				time: 720,
				currentSpaceUid: "room-4",
				initialSpaceUids: [
					"initial",
				],
			},
		});
		const result = await compile(root);
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.StartInvalid,
				failureTag: "InitialSpaceUnassigned",
				path: [
					"start",
					"currentSpaceUid",
				],
				source: root.path,
			}),
		);
	});

	it("reports missing template item and Atmosphere references at their exact authored paths", async () => {
		const root = createRootSource();
		const result = await compile({
			...root,
			value: {
				...root.value,
				spaces: [
					{
						ruleSets: [],
						conditions: [],
						lines: [],
						atmosphereUid: "atmosphere:missing",
						mask: [],
						uid: "template",
						title: "Space",
						width: 2,
						height: 2,
						board: [
							{
								x: 1,
								y: 1,
								itemUid: "missing",
							},
						],
					},
				],
			},
		});
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				source: root.path,
				path: [
					"spaces",
					0,
					"board",
					0,
					"itemUid",
				],
				referenceId: "missing",
			}),
		);
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				source: root.path,
				path: [
					"spaces",
					0,
					"atmosphereUid",
				],
				reference: "atmosphere",
				referenceId: "atmosphere:missing",
			}),
		);
	});

	it.each([
		{
			board: [
				{
					x: 2,
					y: 0,
					itemUid: "item:a",
				},
			],
			message: "Space item is outside its board dimensions.",
		},
		{
			board: [
				{
					x: 0,
					y: 0,
					itemUid: "item:a",
				},
				{
					x: 0,
					y: 0,
					itemUid: "item:a",
				},
			],
			message: "Space items must occupy distinct cells.",
		},
	])("rejects unusable authored template placements: $message", async ({ board, message }) => {
		const root = createRootSource();
		const result = await compile({
			...root,
			value: {
				...root.value,
				spaces: [
					{
						uid: "template",
						ruleSets: [],
						conditions: [],
						lines: [],
						title: "Space",
						atmosphereUid: "atmosphere:default",
						mask: [],
						width: 2,
						height: 2,
						board,
					},
				],
			},
		});
		expect(result.config).toBeUndefined();
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
				source: root.path,
				message,
			}),
		);
	});

	it("reports an unavailable completed config instead of packing it", async () => {
		const result = await compile(undefined);

		expect(result.config).toBeUndefined();
		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
					path: [],
				}),
			]),
		);
	});
});
