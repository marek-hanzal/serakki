import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import {
	createRootSource,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

describe("assertGameConfigValidFx", () => {
	it("returns a completed config when diagnostics contain only warnings", async () => {
		const item = ItemSchema.parse({
			...createSimpleItem("item:plain"),
		});
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					items: {
						[item.uid]: item,
					},
				}),
			]),
		);
		const withWarning = {
			...compilation,
			diagnostics: [
				{
					code: DiagnosticCodeEnumSchema.enum.ResourceUnused,
					severity: DiagnosticSeverityEnumSchema.enum.Warning,
					path: [],
					message: "Unused resource",
					resourceUid: "unused",
				},
			],
		};
		const config = await Effect.runPromise(assertGameConfigValidFx(withWarning));

		expect(withWarning.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ResourceUnused,
					severity: DiagnosticSeverityEnumSchema.enum.Warning,
				}),
			]),
		);
		expect(config.items[item.uid]).toEqual(item);
	});
});
