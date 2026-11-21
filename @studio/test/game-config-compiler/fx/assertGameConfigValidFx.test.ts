import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { assertGameConfigValidFx } from "~studio/game-config-compiler/fx/assertGameConfigValidFx";
import {
	createRootSource,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

const Uids = {
	plain: 101,
	unusedResource: 403,
} as const;

describe("assertGameConfigValidFx", () => {
	it("returns a completed config when diagnostics contain only warnings", async () => {
		const item = ItemSchema.parse({
			...createSimpleItem({
				uid: Uids.plain,
			}),
		});
		const compilation = await Effect.runPromise(
			compileGameSourceFx(
				createRootSource({
					items: {
						[item.uid]: item,
					},
				}),
			).pipe(Effect.provide(TestEngineImageLayer)),
		);
		const withWarning = {
			...compilation,
			diagnostics: [
				{
					code: DiagnosticCodeEnumSchema.enum.ResourceUnused,
					severity: DiagnosticSeverityEnumSchema.enum.Warning,
					path: [],
					message: "Unused resource",
					resourceUid: Uids.unusedResource,
				},
			],
		};
		const config = await Effect.runPromise(
			assertGameConfigValidFx(withWarning).pipe(Effect.provide(TestEngineImageLayer)),
		);

		expect(config.items[item.uid]).toEqual(item);
	});
});
