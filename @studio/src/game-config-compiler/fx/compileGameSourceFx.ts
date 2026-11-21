import { Effect } from "effect";

import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { validatePreparedGameConfigFx } from "~studio/game-config-validation/fx/validatePreparedGameConfigFx";
import type { DiagnosticPathSchema } from "~studio/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { GameCompilationResultSchema } from "../schema/GameCompilationResultSchema";
import type { GameSourceFile } from "~studio/game-config-source/type/GameSourceFile";
import type { GameSourceProvenanceSchema } from "~studio/game-config-diagnostic/schema/GameSourceProvenanceSchema";
import type { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";
import type { ResourceDescriptor } from "~/game-config-resource/type/ResourceDescriptor";
import { validateGameResourcesFn } from "~studio/game-config-validation/fn/validateGameResourcesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareGameSourceProvenanceFn } from "~studio/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";

const SourceFields = [
	"meta",
	"music",
	"sfx",
	"resources",
	"cursors",
	"materials",
	"atmospheres",
	"spaces",
	"start",
	"translations",
] as const;

const readSourceProvenanceFn = (source: GameSourceFile | undefined) => {
	const provenance: GameSourceProvenanceSchema.Type = {
		items: {},
	};
	if (source === undefined) return provenance;
	if (source.value.$schema !== undefined)
		provenance.schema = {
			path: source.path,
		};
	for (const field of SourceFields)
		if (source.value[field] !== undefined) provenance[field] = source.path;
	provenance.items = Object.fromEntries(
		Object.keys(source.value.items).map((itemUid) => [
			itemUid,
			source.path,
		]),
	);
	return provenance;
};

const readSourcePathFn = (
	path: DiagnosticPathSchema.Type,
	provenance: GameSourceProvenanceSchema.Type,
	itemSources: ReadonlyMap<string, string>,
) => {
	const [root, key] = path;
	if (root === "items") return typeof key === "string" ? itemSources.get(key) : undefined;
	if (root === "$schema") return provenance.schema?.path;
	const field = SourceFields.find((field) => field === root);
	return field === undefined ? undefined : provenance[field];
};

/** Admits one complete project config with its exact source path and validation diagnostics. */
export const compileGameSourceFx = Effect.fn("compileGameSourceFx")(function* (
	source: GameSourceFile | undefined,
	skipValidation = false,
	resources?: ReadonlyArray<ResourceDescriptor>,
) {
	const provenance = readSourceProvenanceFn(source);
	const parsed = GameConfigSchema.safeParse(source?.value);
	const itemSources = new Map(Object.entries(provenance.items));
	const diagnostics: GameDiagnosticsSchema.Type = [];

	if (!parsed.success) {
		for (const issue of parsed.error.issues) {
			const path = issue.path.map((segment) =>
				typeof segment === "string" || typeof segment === "number"
					? segment
					: String(segment),
			) satisfies DiagnosticPathSchema.Type;
			diagnostics.push({
				code: DiagnosticCodeEnumSchema.enum.ConfigSchema,
				severity: DiagnosticSeverityEnumSchema.enum.Error,
				path,
				source: readSourcePathFn(path, provenance, itemSources),
				message: issue.message,
				issueCode: issue.code,
			});
		}

		return {
			diagnostics,
			provenance,
		} satisfies GameCompilationResultSchema.Type;
	}

	if (!skipValidation) {
		const config = prepareGameConfigFn(parsed.data);
		const preparedProvenance = prepareGameSourceProvenanceFn(provenance);
		diagnostics.push(
			...(yield* validatePreparedGameConfigFx({
				config,
				provenance: preparedProvenance,
			})),
		);
		if (resources !== undefined)
			diagnostics.push(
				...validateGameResourcesFn({
					config,
					provenance: preparedProvenance,
					resources,
				}),
			);
	}

	return {
		config: parsed.data,
		diagnostics,
		provenance,
	} satisfies GameCompilationResultSchema.Type;
});
