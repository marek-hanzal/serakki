import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";

import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { validateGameResourcesFn } from "~/game-config-validation/fn/validateGameResourcesFn";

/** Prints canonical saved-project semantic and resource-reference diagnostics. */
export const readProjectValidationTextFx = Effect.fn("readProjectValidationTextFx")(function* (
	project: ProjectPayloadSchema.Type,
	includeWarnings = false,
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
	const errors = diagnostics.filter(({ severity }) => severity === "error").length;
	const warnings = diagnostics.length - errors;
	const visibleDiagnostics = includeWarnings
		? diagnostics
		: diagnostics.filter(({ severity }) => severity === "error");
	const lines = [
		"Project validation",
		`Project ID: ${project.projectId}`,
		`Revision: ${project.revision}`,
		`Errors: ${errors}`,
		`Warnings: ${warnings}${includeWarnings ? "" : " (suppressed)"}`,
	];
	for (const diagnostic of visibleDiagnostics) {
		lines.push(
			`- [${diagnostic.severity}] ${diagnostic.code}`,
			`  Path: ${diagnostic.path.join(".")}`,
			`  Message: ${diagnostic.message}`,
		);
		if (diagnostic.source !== undefined) lines.push(`  Source: ${diagnostic.source}`);
	}
	if (visibleDiagnostics.length === 0)
		lines.push(includeWarnings ? "No diagnostics." : "No errors.");
	return lines.join("\n");
});
