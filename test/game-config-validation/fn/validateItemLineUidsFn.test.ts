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
});

it("blocks ambiguous or missing Action recipes at compiler admission while retaining explicit Production choice", async () => {
	const owner = createProducerItem({
		id: "owner",
	});
	const secondLine = createLine({
		uid: "line:second",
	});
	const source = createRootSource({
		items: {
			owner,
		},
	});
	const invalid = await Effect.runPromise(
		compileGameSourceFx({
			...source,
			value: {
				...source.value,
				items: {
					missing: {
						...owner,
						uid: "missing",
						ui: "action",
						production: undefined,
					},
					ambiguous: {
						...owner,
						uid: "ambiguous",
						trigger: "action",
						production: {
							lines: [
								...owner.production!.lines,
								secondLine,
							],
						},
					},
				},
			},
		}),
	);
	expect(invalid.config).toBeUndefined();
	expect(invalid.diagnostics).toEqual([
		expect.objectContaining({
			code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
			severity: "error",
			path: [
				"items",
				"missing",
				"production",
				"lines",
			],
		}),
		expect.objectContaining({
			code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
			severity: "error",
			path: [
				"items",
				"ambiguous",
				"production",
				"lines",
			],
		}),
	]);
	const admitted = await Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items: {
					owner: {
						...owner,
						ui: "action",
						trigger: "action",
						production: {
							lines: owner.production!.lines.map((line) => ({
								...line,
								available: "condition:nighttime",
								visible: "condition:nighttime",
							})),
						},
					},
					explicit: {
						...owner,
						uid: "explicit",
						production: {
							lines: [
								secondLine,
								createLine({
									uid: "line:third",
								}),
							],
						},
					},
				},
			}),
		),
	);
	expect(admitted.diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
	expect(admitted.config?.items.owner?.production?.lines).toHaveLength(1);
	expect(admitted.config?.items.explicit?.production?.lines).toHaveLength(2);
});
