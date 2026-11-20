import { z } from "zod";

import { ConfigSchemaDiagnosticSchema } from "./ConfigSchemaDiagnosticSchema";
import { DuplicateLineUidDiagnosticSchema } from "./DuplicateLineUidDiagnosticSchema";
import { ItemReachabilityDiagnosticSchema } from "./ItemReachabilityDiagnosticSchema";
import { UnusedResourceDiagnosticSchema } from "./UnusedResourceDiagnosticSchema";
import { MissingResourceDiagnosticSchema } from "./MissingResourceDiagnosticSchema";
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
		ItemReachabilityDiagnosticSchema,
	])
	.meta({
		id: "GameDiagnosticSchema",
		description: "One structured completed-game compiler or validator diagnostic.",
	});

export type GameDiagnosticSchema = typeof GameDiagnosticSchema;

export namespace GameDiagnosticSchema {
	export type Type = z.infer<GameDiagnosticSchema>;
}
