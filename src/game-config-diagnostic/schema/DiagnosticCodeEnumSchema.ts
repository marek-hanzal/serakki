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
		SourceSchemaInvalid: "source:schema-invalid",
		InputUnitsInvalid: "input:units-invalid",
		MergeInvalid: "merge:invalid",
		OutcomePositionInvalid: "outcome:position-invalid",
		UnitRenewalStochastic: "units:stochastic-renewal",
		SourceSchemaReferenceConflict: "source:schema-reference-conflict",
		ConfigSchema: "config:schema",
		LineDuplicateUid: "line:duplicate-uid",
		ProductionDuplicateUid: "production:duplicate-uid",
		ProductionMultipleSelections: "production:multiple-selections",
		ConfigKeyUidMismatch: "config:key-uid-mismatch",
		UnitRenewalMissing: "units:missing-renewal",
	})
	.meta({
		id: "DiagnosticCodeEnumSchema",
		description: "The finite vocabulary of completed-game compiler and validator diagnostics.",
	});

export type DiagnosticCodeEnumSchema = typeof DiagnosticCodeEnumSchema;

export namespace DiagnosticCodeEnumSchema {
	export type Type = z.infer<DiagnosticCodeEnumSchema>;
}
