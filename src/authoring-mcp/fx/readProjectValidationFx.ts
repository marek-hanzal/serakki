import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";

import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { validateGameResourcesFn } from "~/game-config-validation/fn/validateGameResourcesFn";

/** Reads canonical saved-project semantic and resource-reference diagnostics. */
export const readProjectValidationFx = Effect.fn("readProjectValidationFx")(function* (
	project: ProjectPayloadSchema.Type,
	{
		format,
		includeWarnings,
	}: {
		readonly format: "text" | "json";
		readonly includeWarnings: boolean;
	},
) {
	const source = `studio:${project.projectId}`;
	const provenance = {
		meta: source,
		resources: source,
		cursors: source,
		spaces: source,
		start: source,
		items: Object.fromEntries(
			Array.from(project.config.itemById.keys()).map((uid) => [
				uid,
				source,
			]),
		),
	};
	const diagnostics = [
		...(yield* validateGameConfigFx({
			config: serializeGameConfigFn(project.config),
			provenance,
		})),
		...validateGameResourcesFn({
			config: project.config,
			provenance: prepareGameSourceProvenanceFn(provenance),
			resources: project.resources.map(({ uid, type }) => ({
				uid,
				path: `${source}/${type}/${uid}.${readResourceExtensionFn(type, uid)}`,
				type,
			})),
		}),
	];
	const errorDiagnostics = diagnostics.filter(({ severity }) => severity === "error");
	const errors = errorDiagnostics.length;
	const warnings = diagnostics.length - errors;
	const visibleDiagnostics = includeWarnings ? diagnostics : errorDiagnostics;
	if (format === "json")
		return JSON.stringify({
			projectId: project.projectId,
			revision: project.revision,
			errors,
			warnings,
			diagnostics: visibleDiagnostics,
		});
	const lines = [
		"Project validation",
		`Project ID: ${readSingleLineValueFn(project.projectId)}`,
		`Revision: ${project.revision}`,
		`Errors: ${errors}`,
		`Warnings: ${warnings}${includeWarnings ? "" : " (suppressed)"}`,
	];
	for (const diagnostic of visibleDiagnostics) {
		lines.push(
			`- [${diagnostic.severity}] ${diagnostic.code}`,
			`  Path: ${formatDiagnosticPathFn(diagnostic.path)}`,
			`  Message: ${readSingleLineValueFn(diagnostic.message)}`,
		);
		if (diagnostic.source !== undefined)
			lines.push(`  Source: ${readSingleLineValueFn(diagnostic.source)}`);
	}
	if (visibleDiagnostics.length === 0)
		lines.push(includeWarnings ? "No diagnostics." : "No errors.");
	return lines.join("\n");
});
