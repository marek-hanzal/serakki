import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourceFx } from "~/game-config-compiler/fx/compileGameSourceFx";
import {
	createLine,
	createProducerItem,
	createRootSource,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";

const lineDiagnostics = async (items: Record<string, unknown>) =>
	(
		await Effect.runPromise(
			compileGameSourceFx(
				createRootSource({
					items,
				}),
			),
		)
	).diagnostics.filter(({ code }) => code === DiagnosticCodeEnumSchema.enum.LineDuplicateUid);

describe("validateItemLineUidsFn", () => {
	it("rejects duplicate line UIDs within one owner", async () => {
		const owner = createProducerItem({
			id: "producer:sawmill",
			production: {
				maxQueueSize: 1,
				lines: [
					{
						...createLine({
							uid: "embedded-line:1",
						}),
						uid: "line:plank",
						runtimeMs: 0,
						ui: "default",
					},
					{
						...createLine({
							uid: "embedded-line:2",
						}),
						uid: "line:plank",
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		});

		expect(
			await lineDiagnostics({
				[owner.uid]: owner,
			}),
		).toEqual([
			expect.objectContaining({
				ownerItemUid: owner.uid,
				lineUid: "line:plank",
				paths: [
					[
						"items",
						owner.uid,
						"production",
						"lines",
						0,
						"uid",
					],
					[
						"items",
						owner.uid,
						"production",
						"lines",
						1,
						"uid",
					],
				],
			}),
		]);
	});

	it("rejects the same line UID across Production and Interval owners with both exact source paths", async () => {
		const first = createProducerItem({
			id: "producer:sawmill",
			production: {
				maxQueueSize: 1,
				lines: [
					{
						...createLine({
							uid: "embedded-line:3",
						}),
						uid: "line:plank",
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		});
		const second = createProducerItem({
			id: "producer:advanced-sawmill",
			interval: [
				{
					uid: "interval",
					intervalMs: 1000,
					lines: [
						{
							...createLine({
								uid: "line:plank",
							}),
							weight: 1,
						},
					],
				},
			],
		});

		expect(
			await lineDiagnostics({
				[first.uid]: first,
				[second.uid]: second,
			}),
		).toEqual([
			expect.objectContaining({
				code: "line:duplicate-uid",
				severity: "error",
				ownerItemUid: second.uid,
				lineUid: "line:plank",
				path: [
					"items",
					second.uid,
					"interval",
					0,
					"lines",
					0,
					"uid",
				],
				paths: [
					[
						"items",
						first.uid,
						"production",
						"lines",
						0,
						"uid",
					],
					[
						"items",
						second.uid,
						"interval",
						0,
						"lines",
						0,
						"uid",
					],
				],
			}),
		]);
	});

	it("accepts multiple weighted Clock lines", async () => {
		const owner = createProducerItem({
			id: "producer:sawmill",
			interval: [
				{
					uid: "interval",
					intervalMs: 1000,
					lines: [
						{
							...createLine({
								uid: "line:plank",
							}),
							weight: 1,
						},
						{
							...createLine({
								uid: "line:beam",
							}),
							weight: 3,
						},
					],
				},
			],
		});
		const result = await Effect.runPromise(
			compileGameSourceFx(
				createRootSource({
					items: {
						[owner.uid]: owner,
					},
				}),
			),
		);
		expect(result.config).toBeDefined();
		expect(result.diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
	});
});

it("rejects an authored Default UID that belongs to another Production", async () => {
	const owner = createProducerItem({
		id: "owner",
	});
	const other = createProducerItem({
		id: "other",
		lines: [
			createLine({
				uid: "line:other",
			}),
		],
	});
	const source = createRootSource({
		items: {
			owner,
			other,
		},
	});
	const result = await Effect.runPromise(
		compileGameSourceFx({
			...source,
			value: {
				...source.value,
				items: {
					...source.value.items,
					owner: {
						...owner,
						production: {
							maxQueueSize: 1,
							lines: owner.production?.lines ?? [],
							defaultLineUid: "line:other",
						},
					},
				},
			},
		}),
	);
	expect(result.config).toBeUndefined();
	expect(result.diagnostics).toEqual([
		expect.objectContaining({
			code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
			severity: "error",
			path: [
				"items",
				"owner",
				"production",
				"defaultLineUid",
			],
		}),
	]);
});

it("warns only for structural Default dependencies and keeps missing-Default Item configurations buildable", async () => {
	const owner = createProducerItem({
		id: "owner",
	});
	const result = await Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items: {
					owner: {
						...owner,
						ui: "simple-production",
						trigger: "default-production",
						production: undefined,
					},
					full: {
						...owner,
						uid: "full",
						ui: "production",
						trigger: "open",
						production: undefined,
					},
				},
			}),
		),
	);
	const warnings = result.diagnostics.filter(
		({ code }) => code === DiagnosticCodeEnumSchema.enum.ItemMissingDefaultProduction,
	);
	expect(result.diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
	expect(warnings).toMatchObject([
		{
			severity: "warning",
			ownerItemUid: "owner",
			purpose: "ui",
			path: [
				"items",
				"owner",
				"ui",
			],
		},
		{
			severity: "warning",
			ownerItemUid: "owner",
			purpose: "trigger",
			path: [
				"items",
				"owner",
				"trigger",
			],
		},
	]);
	const configured = await Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items: {
					owner: {
						...owner,
						ui: "simple-production",
						trigger: "default-production",
						production: {
							...owner.production,
							defaultLineUid: owner.production?.lines[0]?.uid,
							lines: owner.production?.lines.map((line) => ({
								...line,
								available: "condition:daytime",
							})),
						},
					},
				},
			}),
		),
	);
	expect(
		configured.diagnostics.some(
			({ code }) => code === DiagnosticCodeEnumSchema.enum.ItemMissingDefaultProduction,
		),
	).toBe(false);
});
