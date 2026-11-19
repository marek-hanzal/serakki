import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import {
	createLine,
	createProducerItem,
	createRootSource,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { timeConditions } from "~test/condition/support/timeConditions";

const Uids = {
	sawmill: 101,
	owner: 102,
	missing: 103,
	ambiguous: 104,
	explicit: 105,
	plankLine: 601,
	ownerLine: 602,
	secondLine: 603,
	thirdLine: 604,
	daytime: 1001,
	daytimeRuleSet: 1002,
	nighttime: 1003,
	nighttimeRuleSet: 1004,
} as const;

const lineDiagnostics = async (items: Record<number, unknown>) =>
	(
		await Effect.runPromise(
			compileGameSourceFx(
				createRootSource({
					items,
				}),
			).pipe(Effect.provide(TestEngineImageLayer)),
		)
	).diagnostics.filter(({ code }) => code === DiagnosticCodeEnumSchema.enum.LineDuplicateUid);

describe("validateItemLineUidsFn", () => {
	it("rejects duplicate line UIDs within one owner", async () => {
		const owner = createProducerItem({
			uid: Uids.sawmill,
			lines: [
				createLine({
					uid: Uids.plankLine,
				}),
				createLine({
					uid: Uids.plankLine,
				}),
			],
		});

		expect(
			await lineDiagnostics({
				[owner.uid]: owner,
			}),
		).toEqual([
			expect.objectContaining({
				ownerItemUid: owner.uid,
				lineUid: Uids.plankLine,
				paths: [
					[
						"items",
						String(owner.uid),
						"production",
						"lines",
						0,
						"uid",
					],
					[
						"items",
						String(owner.uid),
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
		uid: Uids.owner,
		lines: [
			createLine({
				uid: Uids.ownerLine,
			}),
		],
	});
	const secondLine = createLine({
		uid: Uids.secondLine,
	});
	const source = createRootSource({
		items: {
			[owner.uid]: owner,
		},
	});
	const invalid = await Effect.runPromise(
		compileGameSourceFx({
			...source,
			value: {
				...source.value,
				items: {
					[Uids.missing]: {
						...owner,
						uid: Uids.missing,
						ui: "action",
						production: undefined,
					},
					[Uids.ambiguous]: {
						...owner,
						uid: Uids.ambiguous,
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
		}).pipe(Effect.provide(TestEngineImageLayer)),
	);
	expect(invalid.config).toBeUndefined();
	expect(invalid.diagnostics).toEqual([
		expect.objectContaining({
			code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
			severity: "error",
			path: [
				"items",
				String(Uids.missing),
				"production",
				"lines",
			],
		}),
		expect.objectContaining({
			code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
			severity: "error",
			path: [
				"items",
				String(Uids.ambiguous),
				"production",
				"lines",
			],
		}),
	]);
	const admitted = await Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items: {
					[owner.uid]: {
						...owner,
						...timeConditions(Uids),
						ui: "action",
						trigger: "action",
						production: {
							lines: owner.production!.lines.map((line) => ({
								...line,
								available: Uids.nighttime,
								visible: Uids.nighttime,
							})),
						},
					},
					[Uids.explicit]: {
						...owner,
						uid: Uids.explicit,
						production: {
							lines: [
								secondLine,
								createLine({
									uid: Uids.thirdLine,
								}),
							],
						},
					},
				},
			}),
		).pipe(Effect.provide(TestEngineImageLayer)),
	);
	expect(admitted.diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
	expect(admitted.config?.items[Uids.owner]?.production?.lines).toHaveLength(1);
	expect(admitted.config?.items[Uids.explicit]?.production?.lines).toHaveLength(2);
});
