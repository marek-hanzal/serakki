import type { z } from "zod";
import { match } from "ts-pattern";
import type { GameDiagnosticSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticSchema";
import type { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";

const diagnosticTitles = {
	"source:json-invalid": "Invalid JSON source",
	"resource:duplicate": "Duplicate resource",
	"resource:missing": "Missing resource",
	"resource:type-mismatch": "Wrong resource type",
	"start:invalid": "Invalid game start",
	"resource:unused": "Unused resource",
	"config:missing-reference": "Missing configuration reference",
	"source:schema-invalid": "Invalid source value",
	"outcome:position-invalid": "Invalid outcome drop origin",
	"config:schema": "Invalid project value",
	"line:duplicate-uid": "Duplicate Line UID",
	"config:key-uid-mismatch": "Item key and UID differ",
	"item:unreachable": "Unreachable Item",
	"item:dangling": "Dangling Item",
} satisfies Record<z.infer<typeof DiagnosticCodeEnumSchema>, string>;

const readDiagnosticContextFn = (diagnostic: GameDiagnosticSchema.Type): string | undefined => {
	return match(diagnostic)
		.with(
			{
				code: "line:duplicate-uid",
			},
			(diagnostic) => `${diagnostic.ownerItemUid} · ${diagnostic.lineUid}`,
		)
		.with(
			{
				code: "resource:duplicate",
			},
			{
				code: "resource:missing",
			},
			{
				code: "resource:type-mismatch",
			},
			{
				code: "resource:unused",
			},
			(diagnostic) => String(diagnostic.resourceUid),
		)
		.with(
			{
				code: "item:unreachable",
			},
			{
				code: "item:dangling",
			},
			(diagnostic) => String(diagnostic.itemUid),
		)
		.with(
			{
				code: "config:missing-reference",
			},
			(diagnostic) => `${diagnostic.reference} · ${diagnostic.referenceId}`,
		)
		.with(
			{
				code: "config:key-uid-mismatch",
			},
			(diagnostic) => `${diagnostic.key} / ${diagnostic.uid}`,
		)
		.with(
			{
				code: "start:invalid",
			},
			(diagnostic) => diagnostic.failureTag,
		)
		.with(
			{
				code: "source:json-invalid",
			},
			{
				code: "source:schema-invalid",
			},
			{
				code: "config:schema",
			},
			{
				code: "outcome:position-invalid",
			},
			() => undefined,
		)
		.exhaustive();
};

/** Human-facing copy projected from one machine-readable diagnostic. */
export const readGameDiagnosticPresentationFn = (diagnostic: GameDiagnosticSchema.Type) => ({
	title: diagnosticTitles[diagnostic.code],
	detail: diagnostic.message,
	context: readDiagnosticContextFn(diagnostic),
});
