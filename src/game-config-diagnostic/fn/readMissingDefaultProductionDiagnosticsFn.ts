import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import type { MissingDefaultProductionDiagnosticSchema } from "~/game-config-diagnostic/schema/MissingDefaultProductionDiagnosticSchema";

/** Structural advice shared by completed-config validation and Item Diagnostics. */
export const readMissingDefaultProductionDiagnosticsFn = (
	ownerItemUid: string,
	item: ItemSchema.Type,
	source?: string,
): MissingDefaultProductionDiagnosticSchema.Type[] => {
	if (item.production?.lines.some((line) => line.default)) return [];
	const diagnostics: MissingDefaultProductionDiagnosticSchema.Type[] = [];
	for (const [purpose, required] of [
		[
			"ui",
			item.ui === "simple-production",
		],
		[
			"trigger",
			item.trigger === "default-production",
		],
	] as const) {
		if (!required) continue;
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.ItemMissingDefaultProduction,
			severity: DiagnosticSeverityEnumSchema.enum.Warning,
			ownerItemUid,
			purpose,
			path: [
				"items",
				ownerItemUid,
				purpose,
			],
			source,
			message:
				purpose === "ui"
					? "Simple Production UI has no authored Default Production. Choose a Default or another interface."
					: "Default Production trigger has no authored Default Production. Activation opens the selected Item interface instead.",
		});
	}
	return diagnostics;
};
