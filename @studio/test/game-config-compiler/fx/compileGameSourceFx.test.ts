// long-file: 265 lines; one owner: compileGameSourceFx admission diagnostics and their source provenance.
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import type { GameSourceFile } from "~studio/game-config-source/type/GameSourceFile";
import {
	createProducerItem,
	createLine,
	ValidationTestUids,
	createRootSource,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";

const Uids = {
	producer: 101,
	boardItem: 102,
	line: 601,
	inventorySpace: 202,
	uninitializedSpace: 203,
	template: 204,
	missingItem: 105,
	missingAtmosphere: 302,
} as const;

const compile = (source: GameSourceFile | undefined) =>
	Effect.runPromise(compileGameSourceFx(source).pipe(Effect.provide(TestEngineImageLayer)));

describe("compileGameSourceFx", () => {
	it("rejects Production Drop to a nonnumeric Inventory binding before publication", async () => {
		const root = createRootSource();
		const producer = createProducerItem({
			uid: Uids.producer,
			lines: [
				createLine({
					uid: Uids.line,
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "item",
								subject: "item",
								itemUid: Uids.producer,
								placement: "drop",
								quantity: {
									min: 1,
									max: 1,
								},
								destination: {
									type: "inventory",
									owner: "self",
									spaceUid: ValidationTestUids.initialSpace,
								},
							},
						],
					},
				}),
			],
		});
		const source = createRootSource({
			items: {
				[Uids.producer]: producer,
			},
			spaces: [
				...root.value.spaces,
				{
					...root.value.spaces[0],
					uid: Uids.inventorySpace,
					title: "Inventory",
				},
			],
		});
		expect(
			(await compile(source)).diagnostics.filter(({ severity }) => severity === "error"),
		).toEqual([]);
		const drop = producer.production?.lines[0].outcome;
		const leaf = drop?.type === "sequence" ? drop.outcome[0] : undefined;
		if (
			leaf?.type !== "item" ||
			leaf.destination === undefined ||
			leaf.destination === "previous" ||
			leaf.destination.type !== "inventory"
		)
			throw new Error("Expected an authored Inventory Drop");
		// This raw source injection exercises scalar admission, outside typed fixture construction.
		expect(Reflect.set(leaf.destination, "spaceUid", "__proto__")).toBe(true);
		expect(leaf.destination.spaceUid).toBe("__proto__");
		const result = await compile({
			...source,
			value: {
				...source.value,
				items: {
					[Uids.producer]: producer,
				},
			},
		});
		expect(result.config).toBeUndefined();
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
				issueCode: "invalid_union",
				path: [
					"items",
					String(Uids.producer),
					"production",
					"lines",
					0,
					"outcome",
					"outcome",
					0,
				],
				source: source.path,
			}),
		);
	});

	it("blocks builds when the selected initial Space is not initialized at startup", async () => {
		const root = createRootSource();
		const result = await compile({
			...root,
			value: {
				...root.value,
				start: {
					...root.value.start,
					currentSpaceUid: Uids.uninitializedSpace,
				},
			},
		});
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
				message: "The current Space must be explicitly initialized.",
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
						atmosphereUid: Uids.missingAtmosphere,
						mask: [],
						uid: Uids.template,
						title: "Space",
						width: 2,
						height: 2,
						board: [
							{
								x: 1,
								y: 1,
								itemUid: Uids.missingItem,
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
				referenceId: Uids.missingItem,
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
				referenceId: Uids.missingAtmosphere,
			}),
		);
	});

	it.each([
		{
			board: [
				{
					x: 2,
					y: 0,
					itemUid: Uids.boardItem,
				},
			],
			message: "Space item is outside its board dimensions.",
		},
		{
			board: [
				{
					x: 0,
					y: 0,
					itemUid: Uids.boardItem,
				},
				{
					x: 0,
					y: 0,
					itemUid: Uids.boardItem,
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
						uid: Uids.template,
						title: "Space",
						atmosphereUid: ValidationTestUids.defaultAtmosphere,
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
