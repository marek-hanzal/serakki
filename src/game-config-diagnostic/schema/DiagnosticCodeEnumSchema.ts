import { z } from "zod";

/** The finite vocabulary of completed-game compiler and validator diagnostics. */
export const DiagnosticCodeEnumSchema = z
	.enum({
		SourceJsonInvalid: "source:json-invalid",
		ResourceDuplicate: "resource:duplicate",
		ResourceMissing: "resource:missing",
		ResourceTypeMismatch: "resource:type-mismatch",
		SourceDuplicateRecord: "source:duplicate-record",
		StartInvalid: "start:invalid",
		ResourceUnused: "resource:unused",
		SourceDuplicateProvider: "source:duplicate-provider",
		ConfigMissingReference: "config:missing-reference",
		InfluenceIncompatible: "influence:incompatible",
		SourceSchemaInvalid: "source:schema-invalid",
		OutcomePositionInvalid: "outcome:position-invalid",
		SourceSchemaReferenceConflict: "source:schema-reference-conflict",
		ConfigSchema: "config:schema",
		LineDuplicateUid: "line:duplicate-uid",
		ProductionDuplicateUid: "production:duplicate-uid",
		ProductionMultipleSelections: "production:multiple-selections",
		ItemMissingDefaultProduction: "item:missing-default-production",
		ConfigKeyUidMismatch: "config:key-uid-mismatch",
	})
	.meta({
		id: "DiagnosticCodeEnumSchema",
		description: "The finite vocabulary of completed-game compiler and validator diagnostics.",
	});

export type DiagnosticCodeEnumSchema = typeof DiagnosticCodeEnumSchema;

export namespace DiagnosticCodeEnumSchema {
	export type Type = z.infer<DiagnosticCodeEnumSchema>;
}
