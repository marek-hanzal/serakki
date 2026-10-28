import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { GameSourceFileSchema } from "~/game-config-source/schema/GameSourceFileSchema";
import { createRootSource } from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";

const compile = (...sources: GameSourceFileSchema.Type[]) =>
	Effect.runPromise(compileGameSourcesFx(sources));

describe("compileGameSourcesFx", () => {
	it("blocks builds without a template assignment for the selected initial space", async () => {
		const root = createRootSource({
			start: {
				time: 720,
				currentSpace: 4,
				spaces: [],
			},
		});
		const result = await compile(root);
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.StartInvalid,
				failureTag: "InitialSpaceUnassigned",
				path: [
					"start",
					"currentSpace",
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
				templates: [
					{
						atmosphereUid: "atmosphere:missing",
						uid: "template",
						title: "Template",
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
					"templates",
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
					"templates",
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
			message: "Template item is outside its board dimensions.",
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
			message: "Template items must occupy distinct cells.",
		},
	])("rejects unusable authored template placements: $message", async ({ board, message }) => {
		const root = createRootSource();
		const result = await compile({
			...root,
			value: {
				...root.value,
				templates: [
					{
						uid: "template",
						title: "Template",
						atmosphereUid: "atmosphere:default",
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

	it("reports missing completed root fields instead of packing a fragment", async () => {
		const result = await compile(
			GameSourceFileSchema.parse({
				path: "/game/game.json",
				value: {
					meta: {
						id: "game:test",
						title: "Test",
						board: {
							width: 1,
							height: 1,
						},
					},
					items: {},
				},
			}),
		);

		expect(result.config).toBeUndefined();
		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
					path: [
						"start",
					],
				}),
			]),
		);
	});
});
