import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { prepareGameSourceProvenanceFn } from "~studio/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { Effect } from "effect";

import { validatePreparedGameConfigFx } from "~studio/game-config-validation/fx/validatePreparedGameConfigFx";
import { validateGameResourcesFn } from "~studio/game-config-validation/fn/validateGameResourcesFn";

/** Reads accepted-project diagnostics without copying its immutable Config snapshot. */
export const readProjectValidationFx = Effect.fn("readProjectValidationFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	{
		includeWarnings,
	}: {
		readonly includeWarnings: boolean;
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
	return readMcpJsonResultFn({
		token: project.token,
		projectId: project.projectId,
		revision: project.revision,
		errors,
		warnings,
		diagnostics: includeWarnings ? diagnostics : errorDiagnostics,
	});
});
