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
		const units = ItemSchema.parse({
			...createSimpleItem("item:units"),

			units: {
				amount: 1,
				lines: [],
			},
		});
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					items: {
						[units.uid]: units,
					},
				}),
			]),
		);
		const config = await Effect.runPromise(assertGameConfigValidFx(compilation));

		expect(compilation.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.UnitRenewalMissing,
					severity: DiagnosticSeverityEnumSchema.enum.Warning,
				}),
			]),
		);
		expect(config.items[units.uid]).toEqual(units);
	});
});
