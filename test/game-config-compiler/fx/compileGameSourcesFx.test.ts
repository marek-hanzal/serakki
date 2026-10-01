import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { GameSourceFileSchema } from "~/game-config-source/schema/GameSourceFileSchema";
import {
	createLine,
	createProducerItem,
	createRootSource,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { DiagnosticProviderEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticProviderEnumSchema";

const compile = (...sources: GameSourceFileSchema.Type[]) =>
	Effect.runPromise(compileGameSourcesFx(sources));

describe("compileGameSourcesFx", () => {
	it("blocks builds without a template assignment for the selected initial space", async () => {
		const root = createRootSource({
			start: {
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

	it("reports missing template item references at their exact authored path", async () => {
		const root = createRootSource();
		const result = await compile({
			...root,
			value: {
				...root.value,
				templates: [
					{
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

	it("produces one completed schema-valid game config", async () => {
		const item = createSimpleItem("item:a");
		const result = await compile(
			createRootSource({
				items: {
					[item.uid]: item,
				},
			}),
		);

		expect(result.config?.items[item.uid]).toEqual(item);
		expect(result.diagnostics).toEqual([]);
	});

	it("preserves gameplay-event SFX assignments with their source provenance", async () => {
		const root = createRootSource();
		const result = await compile(
			GameSourceFileSchema.parse({
				...root,
				value: {
					...root.value,
					sfx: {
						events: {
							"job:started": "job-start",
						},
					},
				},
			}),
		);

		expect(result.config?.sfx?.events).toEqual({
			"job:started": "job-start",
		});
		expect(result.provenance.sfx).toBe("/game/game.json");
		expect(result.diagnostics).toEqual([]);
	});

	it("preserves authored scale and layered default composition", async () => {
		const item = {
			...createSimpleItem("item:layered"),
			artwork: {
				scale: 0.65,
				default: [
					"artwork:base",
					"artwork:overlay",
				],
			},
		};
		const result = await compile(
			createRootSource({
				items: {
					[item.uid]: item,
				},
			}),
		);

		expect(result.config?.items[item.uid]?.artwork).toEqual(item.artwork);
		expect(result.diagnostics).toEqual([]);
	});

	it("preserves an authored default line through the compiler used by packing", async () => {
		const item = createProducerItem({
			id: "item:producer",
			lines: [
				createLine({
					default: true,
					uid: "line:default",
				}),
			],
		});
		const result = await compile(
			createRootSource({
				items: {
					[item.uid]: item,
				},
			}),
		);
		const compiled = result.config?.items[item.uid];
		if (compiled === undefined) {
			throw new Error("Expected compiled producer.");
		}

		expect(compiled.lines[0]?.default).toBe(true);
		expect(result.diagnostics).toEqual([]);
	});

	it("reports missing completed root fields instead of packing a fragment", async () => {
		const result = await compile(
			GameSourceFileSchema.parse({
				path: "/game/game.json",
				value: {
					meta: {
						runtime: "mini",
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

	it("reports duplicate item keys with both source paths", async () => {
		const item = createSimpleItem("item:a");
		const result = await compile(
			createRootSource({
				items: {
					[item.uid]: item,
				},
			}),
			GameSourceFileSchema.parse({
				path: "/game/items/a.json",
				value: {
					items: {
						[item.uid]: item,
					},
				},
			}),
		);

		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.SourceDuplicateRecord,
					entity: DiagnosticRecordEntityEnumSchema.enum.Item,
					key: item.uid,
					sources: [
						"/game/game.json",
						"/game/items/a.json",
					],
				}),
			]),
		);
	});

	it("reports duplicate singleton providers", async () => {
		const result = await compile(
			createRootSource(),
			GameSourceFileSchema.parse({
				path: "/game/other.json",
				value: {
					meta: {
						runtime: "mini",
						id: "game:other",
						title: "Other",
						board: {
							width: 1,
							height: 1,
						},
					},
				},
			}),
		);

		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.SourceDuplicateProvider,
					provider: DiagnosticProviderEnumSchema.enum.Meta,
				}),
			]),
		);
	});

	it("accepts equivalent relative JSON Schema references", async () => {
		const result = await compile(
			createRootSource(),
			GameSourceFileSchema.parse({
				path: "/game/items/a.json",
				value: {
					$schema: "../schema.json",
					items: {},
				},
			}),
		);

		expect(result.diagnostics).not.toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.SourceSchemaReferenceConflict,
				}),
			]),
		);
		expect(result.config?.$schema).toBe("schema.json");
	});

	it("accepts equivalent portable relative JSON Schema references", async () => {
		const result = await compile(
			createRootSource({
				path: "game.json",
			}),
			GameSourceFileSchema.parse({
				path: "items/a.json",
				value: {
					$schema: "../schema.json",
				},
			}),
		);

		expect(result.diagnostics).not.toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.SourceSchemaReferenceConflict,
				}),
			]),
		);
		expect(result.config?.$schema).toBe("schema.json");
	});

	it("completes an absent item fragment collection as empty", async () => {
		const result = await compile(
			GameSourceFileSchema.parse({
				path: "/game/game.json",
				value: {
					resources: {
						hero: "hero",
					},
					meta: {
						runtime: "mini",
						id: "game:test",
						title: "Test",
						board: {
							width: 1,
							height: 1,
						},
					},
					templates: [
						{
							uid: "initial",
							title: "Initial",
							width: 1,
							height: 1,
							board: [],
						},
					],
					start: {
						currentSpace: 0,
						spaces: [
							{
								space: 0,
								templateUid: "initial",
							},
						],
					},
				},
			}),
		);

		expect(result.config?.items).toEqual({});
		expect(result.diagnostics).toEqual([]);
	});

	it("accepts explicit empty completed collections", async () => {
		const result = await compile(createRootSource());

		expect(result.config?.items).toEqual({});
	});

	it("reports JSON Schema references resolving to different targets", async () => {
		const result = await compile(
			createRootSource(),
			GameSourceFileSchema.parse({
				path: "/game/items/a.json",
				value: {
					$schema: "../different-schema.json",
					items: {},
				},
			}),
		);

		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.SourceSchemaReferenceConflict,
					sources: [
						"/game/game.json",
						"/game/items/a.json",
					],
				}),
			]),
		);
	});
});
