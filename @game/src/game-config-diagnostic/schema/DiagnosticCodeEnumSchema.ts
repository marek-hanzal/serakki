import { z } from "zod";

/** The finite vocabulary of completed-game compiler and validator diagnostics. */
export const DiagnosticCodeEnumSchema = z
	.enum({
		SourceJsonInvalid: "source:json-invalid",
		ResourceDuplicate: "resource:duplicate",
		ResourceMissing: "resource:missing",
		ResourceTypeMismatch: "resource:type-mismatch",
		StartInvalid: "start:invalid",
		ResourceUnused: "resource:unused",
		ConfigMissingReference: "config:missing-reference",
		SourceSchemaInvalid: "source:schema-invalid",
		OutcomePositionInvalid: "outcome:position-invalid",
		ConfigSchema: "config:schema",
		LineDuplicateUid: "line:duplicate-uid",
		ConfigKeyUidMismatch: "config:key-uid-mismatch",
		ItemUnreachable: "item:unreachable",
		ItemDangling: "item:dangling",
	})
	.meta({
		id: "DiagnosticCodeEnumSchema",
		description: "The finite vocabulary of completed-game compiler and validator diagnostics.",
	});
