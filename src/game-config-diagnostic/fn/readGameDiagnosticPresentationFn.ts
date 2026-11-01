import { match } from "ts-pattern";
import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";
import type { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";

const diagnosticTitles = {
	"source:json-invalid": "Invalid JSON source",
	"resource:duplicate": "Duplicate resource",
	"resource:missing": "Missing resource",
	"resource:type-mismatch": "Wrong resource type",
	"start:invalid": "Invalid game start",
	"resource:unused": "Unused resource",
	"config:missing-reference": "Missing configuration reference",
	"influence:incompatible": "Incompatible Influence",
	"source:schema-invalid": "Invalid source value",
	"outcome:position-invalid": "Invalid outcome drop origin",
	"config:schema": "Invalid project value",
	"line:duplicate-uid": "Duplicate Line UID",
	"production:duplicate-uid": "Duplicate Production UID",
	"production:multiple-selections": "Multiple Default Productions",
	"item:missing-default-production": "Missing Default Production",
	"config:key-uid-mismatch": "Item key and UID differ",
} satisfies Record<DiagnosticCodeEnumSchema.Type, string>;

const readDiagnosticContextFn = (diagnostic: GameDiagnosticSchema.Type): string | undefined => {
	return match(diagnostic)
		.with(
			{
				code: "item:missing-default-production",
			},
			(diagnostic) => diagnostic.ownerItemUid,
		)
		.with(
			{
				code: "line:duplicate-uid",
			},
			(diagnostic) =>
				`${diagnostic.ownerItemUid ?? diagnostic.ownerSpaceUid} · ${diagnostic.lineUid}`,
		)
		.with(
			{
				code: "production:duplicate-uid",
			},
			(diagnostic) => `${diagnostic.ownerItemUid} · ${diagnostic.productionUid}`,
		)
		.with(
			{
				code: "production:multiple-selections",
			},
			(diagnostic) => `${diagnostic.ownerItemUid} · ${diagnostic.productionUids.join(" / ")}`,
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
			(diagnostic) => diagnostic.resourceUid,
		)
		.with(
			{
				code: "influence:incompatible",
			},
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
