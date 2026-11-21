import { readSingleLineValueFn } from "~/single-line-text/fn/readSingleLineValueFn";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameSourceProvenanceFn } from "~studio/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { Effect } from "effect";

import { validatePreparedGameConfigFx } from "~studio/game-config-validation/fx/validatePreparedGameConfigFx";
import { validateGameResourcesFn } from "~studio/game-config-validation/fn/validateGameResourcesFn";

/** Reads accepted-project diagnostics without copying its immutable Config snapshot. */
export const readProjectValidationFx = Effect.fn("readProjectValidationFx")(function* (
	project: ProjectPayloadSchema.Type,
	{
		format,
		includeWarnings,
		publishReport,
	}: {
		readonly format: "text" | "json";
		readonly includeWarnings: boolean;
		readonly publishReport: boolean;
	},
) {
	const config = project.config;
	const source = `studio:${project.projectId}`;
	const provenance = prepareGameSourceProvenanceFn({
		meta: source,
		resources: source,
		cursors: source,
		spaces: source,
		start: source,
		items: Object.fromEntries(
			Array.from(config.itemById.keys()).map((uid) => [
				uid,
				source,
			]),
		),
	});
	const diagnostics = [
		...(yield* validatePreparedGameConfigFx({
			config,
			provenance,
		})),
		...validateGameResourcesFn({
			config,
			provenance,
			resources: project.resources.map(({ uid, type }) => ({
				uid,
				path: `${source}/${type}/${uid}.${readResourceExtensionFn(type)}`,
				type,
			})),
		}),
	];
	const errorDiagnostics = diagnostics.filter(({ severity }) => severity === "error");
	const errors = errorDiagnostics.length;
	const warnings = diagnostics.length - errors;
	const visibleDiagnostics = includeWarnings ? diagnostics : errorDiagnostics;
	const report = {
		projectId: project.projectId,
		revision: project.revision,
		errors,
		warnings,
		diagnostics: visibleDiagnostics,
	};
	if (format === "json") {
		const text = JSON.stringify(report);
		return {
			text,
			reportJson: publishReport ? text : undefined,
		};
	}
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
	return {
		text: lines.join("\n"),
		reportJson: publishReport ? JSON.stringify(report) : undefined,
	};
});
