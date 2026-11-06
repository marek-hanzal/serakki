import { z } from "zod";

/** The canonical record domain referenced by one completed-game diagnostic. */
export const DiagnosticRecordEntityEnumSchema = z
	.enum({
		Item: "item",
		Group: "group",
		Line: "line",
		Production: "production",
		Space: "space",
		Atmosphere: "atmosphere",
		AtmospherePoint: "atmosphere-point",
		Material: "material",
		Playlist: "playlist",
		RuleSet: "ruleset",
		Condition: "condition",
		Influence: "influence",
		Counter: "counter",
	})
	.meta({
		id: "DiagnosticRecordEntityEnumSchema",
		description: "The canonical record domain referenced by one completed-game diagnostic.",
	});

export type DiagnosticRecordEntityEnumSchema = typeof DiagnosticRecordEntityEnumSchema;

export namespace DiagnosticRecordEntityEnumSchema {
	export type Type = z.infer<DiagnosticRecordEntityEnumSchema>;
}
