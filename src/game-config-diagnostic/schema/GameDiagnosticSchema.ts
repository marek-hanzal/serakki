import { z } from "zod";

import { ConfigSchemaDiagnosticSchema } from "./ConfigSchemaDiagnosticSchema";
import { DuplicateProductionUidDiagnosticSchema } from "./DuplicateProductionUidDiagnosticSchema";
import { DuplicateLineUidDiagnosticSchema } from "./DuplicateLineUidDiagnosticSchema";
import { DuplicateProviderDiagnosticSchema } from "./DuplicateProviderDiagnosticSchema";
import { UnusedResourceDiagnosticSchema } from "./UnusedResourceDiagnosticSchema";
import { MissingResourceDiagnosticSchema } from "./MissingResourceDiagnosticSchema";
import { MultipleProductionSelectionsDiagnosticSchema } from "./MultipleProductionSelectionsDiagnosticSchema";
import { DuplicateResourceDiagnosticSchema } from "./DuplicateResourceDiagnosticSchema";
import { DuplicateRecordDiagnosticSchema } from "./DuplicateRecordDiagnosticSchema";
import { InvalidInputUnitsDiagnosticSchema } from "./InvalidInputUnitsDiagnosticSchema";
import { InvalidMergeDiagnosticSchema } from "./InvalidMergeDiagnosticSchema";
import { InvalidOutcomePositionDiagnosticSchema } from "./InvalidOutcomePositionDiagnosticSchema";
import { KeyUidMismatchDiagnosticSchema } from "./KeyUidMismatchDiagnosticSchema";
import { MissingUnitRenewalWarningDiagnosticSchema } from "./MissingUnitRenewalWarningDiagnosticSchema";
import { StochasticUnitRenewalWarningDiagnosticSchema } from "./StochasticUnitRenewalWarningDiagnosticSchema";
import { MissingReferenceDiagnosticSchema } from "./MissingReferenceDiagnosticSchema";
import { SchemaReferenceConflictDiagnosticSchema } from "./SchemaReferenceConflictDiagnosticSchema";
import { StartInvalidDiagnosticSchema } from "./StartInvalidDiagnosticSchema";
import { SourceJsonDiagnosticSchema } from "./SourceJsonDiagnosticSchema";
import { SourceSchemaDiagnosticSchema } from "./SourceSchemaDiagnosticSchema";
import { ResourceTypeMismatchDiagnosticSchema } from "./ResourceTypeMismatchDiagnosticSchema";

export const GameDiagnosticSchema = z
	.discriminatedUnion("code", [
		DuplicateRecordDiagnosticSchema,
		DuplicateProviderDiagnosticSchema,
		DuplicateResourceDiagnosticSchema,
		MissingResourceDiagnosticSchema,
		ResourceTypeMismatchDiagnosticSchema,
		UnusedResourceDiagnosticSchema,
		SchemaReferenceConflictDiagnosticSchema,
		ConfigSchemaDiagnosticSchema,
		KeyUidMismatchDiagnosticSchema,
		MissingReferenceDiagnosticSchema,
		InvalidInputUnitsDiagnosticSchema,
		InvalidMergeDiagnosticSchema,
		InvalidOutcomePositionDiagnosticSchema,
		MissingUnitRenewalWarningDiagnosticSchema,
		StochasticUnitRenewalWarningDiagnosticSchema,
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
