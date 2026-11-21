import { z } from "zod";

import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";

export const ItemReachabilityDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"ItemUnreachable",
			"ItemDangling",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Warning",
		]),
		itemUid: IdSchema,
	})
	.strict()
	.meta({
		id: "ItemReachabilityDiagnosticSchema",
		description:
			"An advisory Item finding: item:unreachable never appears from the start, item:dangling has no authored relationship at all.",
	});
