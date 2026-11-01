import { z } from "zod";
import { MissingDefaultProductionDiagnosticSchema } from "./MissingDefaultProductionDiagnosticSchema";
import { InfluenceCompatibilityDiagnosticSchema } from "./InfluenceCompatibilityDiagnosticSchema";

import { ConfigSchemaDiagnosticSchema } from "./ConfigSchemaDiagnosticSchema";
import { DuplicateProductionUidDiagnosticSchema } from "./DuplicateProductionUidDiagnosticSchema";
import { DuplicateLineUidDiagnosticSchema } from "./DuplicateLineUidDiagnosticSchema";
import { UnusedResourceDiagnosticSchema } from "./UnusedResourceDiagnosticSchema";
import { MissingResourceDiagnosticSchema } from "./MissingResourceDiagnosticSchema";
import { MultipleProductionSelectionsDiagnosticSchema } from "./MultipleProductionSelectionsDiagnosticSchema";
import { DuplicateResourceDiagnosticSchema } from "./DuplicateResourceDiagnosticSchema";
import { InvalidOutcomePositionDiagnosticSchema } from "./InvalidOutcomePositionDiagnosticSchema";
import { KeyUidMismatchDiagnosticSchema } from "./KeyUidMismatchDiagnosticSchema";
import { MissingReferenceDiagnosticSchema } from "./MissingReferenceDiagnosticSchema";
import { StartInvalidDiagnosticSchema } from "./StartInvalidDiagnosticSchema";
import { SourceJsonDiagnosticSchema } from "./SourceJsonDiagnosticSchema";
import { SourceSchemaDiagnosticSchema } from "./SourceSchemaDiagnosticSchema";
import { ResourceTypeMismatchDiagnosticSchema } from "./ResourceTypeMismatchDiagnosticSchema";

export const GameDiagnosticSchema = z
	.discriminatedUnion("code", [
		MissingDefaultProductionDiagnosticSchema,
		InfluenceCompatibilityDiagnosticSchema,
		DuplicateResourceDiagnosticSchema,
		MissingResourceDiagnosticSchema,
		ResourceTypeMismatchDiagnosticSchema,
		UnusedResourceDiagnosticSchema,
		ConfigSchemaDiagnosticSchema,
		KeyUidMismatchDiagnosticSchema,
		MissingReferenceDiagnosticSchema,
		InvalidOutcomePositionDiagnosticSchema,
		StartInvalidDiagnosticSchema,
		SourceJsonDiagnosticSchema,
		SourceSchemaDiagnosticSchema,
		DuplicateLineUidDiagnosticSchema,
		DuplicateProductionUidDiagnosticSchema,
		MultipleProductionSelectionsDiagnosticSchema,
	])
	.meta({
		id: "GameDiagnosticSchema",
		description: "One structured completed-game compiler or validator diagnostic.",
	});

export type GameDiagnosticSchema = typeof GameDiagnosticSchema;

export namespace GameDiagnosticSchema {
	export type Type = z.infer<GameDiagnosticSchema>;
}
