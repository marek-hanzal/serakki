import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import {
	createLine,
	createProducerItem,
	createRootSource,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";

const lineDiagnostics = async (items: Record<string, unknown>) =>
	(
		await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					items,
				}),
			]),
		)
	).diagnostics.filter(({ code }) => code === DiagnosticCodeEnumSchema.enum.LineDuplicateUid);

const selectionDiagnostics = async (items: Record<string, unknown>) =>
	(
		await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					items,
				}),
			]),
		)
	).diagnostics.filter(
		({ code }) => code === DiagnosticCodeEnumSchema.enum.ProductionMultipleSelections,
	);

describe("validateItemLineUidsFn", () => {
	it("rejects duplicate line UIDs within one owner", async () => {
		const owner = createProducerItem({
			id: "producer:sawmill",
			lines: [
				createLine({
					uid: "line:plank",
				}),
				createLine({
					uid: "line:plank",
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:plank",
						lineUid: "line:plank",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "line:plank",
						lineUid: "line:plank",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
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
						"lines",
						0,
						"uid",
					],
					[
						"items",
						owner.uid,
						"lines",
						1,
						"uid",
					],
				],
			}),
		]);
	});

	it("rejects the same line UID on different owners with both exact source paths", async () => {
		const first = createProducerItem({
			id: "producer:sawmill",
			lines: [
				createLine({
					uid: "line:plank",
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:plank",
						lineUid: "line:plank",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		});
		const second = createProducerItem({
			id: "producer:advanced-sawmill",
			lines: [
				createLine({
					uid: "line:plank",
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:plank",
						lineUid: "line:plank",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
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
					"lines",
					0,
					"uid",
				],
				paths: [
					[
						"items",
						first.uid,
						"lines",
						0,
						"uid",
					],
					[
						"items",
						second.uid,
						"lines",
						0,
						"uid",
					],
				],
			}),
		]);
	});

	it("rejects two authored Default Productions with both use identities", async () => {
		const owner = createProducerItem({
			id: "producer:sawmill",
			lines: [
				createLine({
					uid: "line:plank",
				}),
				createLine({
					uid: "line:beam",
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "production:plank",
						lineUid: "line:plank",
						runtimeMs: 0,
						default: true,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "production:beam",
						lineUid: "line:beam",
						runtimeMs: 0,
						default: true,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		});
		expect(
			await selectionDiagnostics({
				[owner.uid]: owner,
			}),
		).toEqual([
			expect.objectContaining({
				ownerItemUid: owner.uid,
				productionUids: [
					"production:plank",
					"production:beam",
				],
				paths: [
					[
						"items",
						owner.uid,
						"production",
						"lines",
						0,
						"default",
					],
					[
						"items",
						owner.uid,
						"production",
						"lines",
						1,
						"default",
					],
				],
			}),
		]);
	});

	it("accepts multiple weighted Clock lines", async () => {
		const owner = createProducerItem({
			id: "producer:sawmill",
			interval: {
				intervalMs: 1000,
				lines: [
					{
						lineUid: "line:plank",
						weight: 1,
					},
					{
						lineUid: "line:beam",
						weight: 3,
					},
				],
			},
			lines: [
				{
					...createLine({
						uid: "line:plank",
					}),
				},
				{
					...createLine({
						uid: "line:beam",
					}),
				},
			],
		});
		expect(
			await selectionDiagnostics({
				[owner.uid]: owner,
			}),
		).toEqual([]);
	});

	it("reports the authored-default conflict independently from duplicate line identity", async () => {
		const owner = createProducerItem({
			id: "producer:sawmill",
			lines: [
				createLine({
					uid: "line:plank",
				}),
				createLine({
					uid: "line:plank",
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:plank",
						lineUid: "line:plank",
						runtimeMs: 0,
						default: true,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "line:plank",
						lineUid: "line:plank",
						runtimeMs: 0,
						default: true,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		});

		expect(
			await selectionDiagnostics({
				[owner.uid]: owner,
			}),
		).toEqual([
			expect.objectContaining({
				ownerItemUid: owner.uid,
				productionUids: [
					"line:plank",
					"line:plank",
				],
				paths: [
					[
						"items",
						owner.uid,
						"production",
						"lines",
						0,
						"default",
					],
					[
						"items",
						owner.uid,
						"production",
						"lines",
						1,
						"default",
					],
				],
			}),
		]);
	});
});
