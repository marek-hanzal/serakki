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
