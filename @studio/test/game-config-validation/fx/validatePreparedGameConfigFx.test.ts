import { Effect } from "effect";
import { expect, it } from "vitest";

import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { validatePreparedGameConfigFx } from "~studio/game-config-validation/fx/validatePreparedGameConfigFx";
import {
	createRootSource,
	createSimpleItem,
	prepareRootSource,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";

const Uids = {
	recordKey: 104,
	embedded: 105,
} as const;

it("reports an Item record key that differs from its embedded UID", async () => {
	const diagnostics = await Effect.runPromise(
		validatePreparedGameConfigFx(
			prepareRootSource(
				createRootSource({
					items: {
						[Uids.recordKey]: createSimpleItem({
							uid: Uids.embedded,
						}),
					},
				}),
			),
		).pipe(Effect.provide(TestEngineImageLayer)),
	);

	expect(diagnostics).toContainEqual(
		expect.objectContaining({
			code: DiagnosticCodeEnumSchema.enum.ConfigKeyUidMismatch,
			entity: DiagnosticRecordEntityEnumSchema.enum.Item,
			key: Uids.recordKey,
			uid: Uids.embedded,
			path: [
				"items",
				String(Uids.recordKey),
				"uid",
			],
			source: "/game/project.json",
		}),
	);
});

it("reports project-wide Interval UID collisions at both Item definitions", async () => {
	const interval = {
		uid: 606,
		intervalMs: 100,
		type: "sequence" as const,
		outcome: [],
	};
	const first = 604;
	const second = 605;
	const diagnostics = await Effect.runPromise(
		validatePreparedGameConfigFx(
			prepareRootSource(
				createRootSource({
					items: {
						[first]: {
							...createSimpleItem({
								uid: first,
							}),
							interval: [
								interval,
							],
						},
						[second]: {
							...createSimpleItem({
								uid: second,
							}),
							interval: [
								interval,
							],
						},
					},
				}),
			),
		).pipe(Effect.provide(TestEngineImageLayer)),
	);

	expect(diagnostics.filter(({ severity }) => severity === "error")).toEqual(
		[
			first,
			second,
		].map((uid) =>
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
				issueCode: "duplicate-interval-uid",
				path: [
					"items",
					String(uid),
					"interval",
					0,
					"uid",
				],
				source: "/game/project.json",
			}),
		),
	);
});
