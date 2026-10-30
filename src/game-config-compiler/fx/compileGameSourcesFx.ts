import { Effect } from "effect";
import { match, P } from "ts-pattern";

import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticProviderEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticProviderEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameSourceSchema } from "~/game-config-source/schema/GameSourceSchema";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import type { DiagnosticPathSchema } from "~/game-config-diagnostic/schema/DiagnosticPathSchema";
import type { GameCompilationResultSchema } from "../schema/GameCompilationResultSchema";
import type { GameSourceFileSchema } from "~/game-config-source/schema/GameSourceFileSchema";
import type { GameSourceProvenanceSchema } from "~/game-config-source/schema/GameSourceProvenanceSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import { validateGameResourcesFn } from "~/game-config-validation/fn/validateGameResourcesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";

const resolveSourceReferenceFn = (sourcePath: string, reference: string) => {
	const portableSource = sourcePath.replaceAll("\\", "/");
	const portableReference = reference.replaceAll("\\", "/");
	const absoluteReference =
		portableReference.startsWith("/") || /^[A-Za-z]:\//.test(portableReference);
	const sourceDirectory = portableSource.includes("/")
		? portableSource.slice(0, portableSource.lastIndexOf("/"))
		: ".";
	const unresolved = absoluteReference
		? portableReference
		: `${sourceDirectory}/${portableReference}`;
	const drive = unresolved.match(/^[A-Za-z]:/)?.[0];
	const absolute = drive !== undefined || unresolved.startsWith("/");
	const segments: string[] = [];
	for (const segment of unresolved.replace(/^[A-Za-z]:/, "").split("/")) {
		if (segment === "" || segment === ".") continue;
		if (segment === "..") {
			if (segments.at(-1) !== undefined && segments.at(-1) !== "..") {
				segments.pop();
			} else if (!absolute) {
				segments.push(segment);
			}
			continue;
		}
		segments.push(segment);
	}
	const prefix = match({
		drive,
		absolute,
	})
		.with(
			{
				drive: P.string,
			},
			({ drive }) => `${drive}/`,
		)
		.with(
			{
				absolute: true,
			},
			() => "/",
		)
		.otherwise(() => "");
	return `${prefix}${segments.join("/")}` || (absolute ? prefix : ".");
};

/** Keeps the first source provider and records every conflicting provider with provenance. */
const assembleGameSourcesFn = (sources: ReadonlyArray<GameSourceFileSchema.Type>) => {
	const value: GameSourceSchema.Type = {
		items: {},
		spaces: [],
	};
	const provenance: GameSourceProvenanceSchema.Type = {
		items: {},
	};
	const itemById = new Map<string, ItemSchema.Type>();
	const itemSourceById = new Map<string, string>();
	const diagnostics: GameDiagnosticsSchema.Type = [];

	for (const source of sources) {
		const schemaReference = source.value.$schema;
		if (schemaReference !== undefined) {
			const resolved = resolveSourceReferenceFn(source.path, schemaReference);
			const current = provenance.schema;
			match({
				current,
				resolutionMatches: current?.resolved === resolved,
			})
				.with(
					{
						current: undefined,
					},
					() => {
						value.$schema = schemaReference;
						provenance.schema = {
							path: source.path,
							value: schemaReference,
							resolved,
						};
					},
				)
				.with(
					{
						current: P.nonNullable,
						resolutionMatches: false,
					},
					({ current }) => {
						diagnostics.push({
							code: DiagnosticCodeEnumSchema.enum.SourceSchemaReferenceConflict,
							severity: DiagnosticSeverityEnumSchema.enum.Error,
							path: [
								"$schema",
							],
							source: source.path,
							message: `JSON Schema reference ${JSON.stringify(schemaReference)} conflicts with ${JSON.stringify(current.value)}.`,
							values: [
								current.value,
								schemaReference,
							],
							sources: [
								current.path,
								source.path,
							],
						});
					},
				)
				.with(
					{
						current: P.nonNullable,
						resolutionMatches: true,
					},
					({ current }) => {
						const currentParents = current.value
							.split("/")
							.filter((part) => part === "..").length;
						const nextParents = schemaReference
							.split("/")
							.filter((part) => part === "..").length;
						if (nextParents < currentParents) {
							value.$schema = schemaReference;
							provenance.schema = {
								path: source.path,
								value: schemaReference,
								resolved,
							};
						}
					},
				)
				.exhaustive();
		}

		for (const provider of DiagnosticProviderEnumSchema.options) {
			const providerValue = source.value[provider];
			if (providerValue === undefined) continue;

			const previousPath = provenance[provider];
			if (previousPath !== undefined) {
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.SourceDuplicateProvider,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					path: [
						provider,
					],
					source: source.path,
					message: `Game field ${provider} is provided by more than one source fragment.`,
					provider,
					sources: [
						previousPath,
						source.path,
					],
				});
				continue;
			}

			provenance[provider] = source.path;
			match(provider)
				.with(DiagnosticProviderEnumSchema.enum.Meta, () => {
					value.meta = source.value.meta;
				})
				.with(DiagnosticProviderEnumSchema.enum.Music, () => {
					value.music = source.value.music;
				})
				.with(DiagnosticProviderEnumSchema.enum.Sfx, () => {
					value.sfx = source.value.sfx;
				})
				.with(DiagnosticProviderEnumSchema.enum.Resources, () => {
					value.resources = source.value.resources;
				})
				.with(DiagnosticProviderEnumSchema.enum.Cursors, () => {
					value.cursors = source.value.cursors;
				})
				.with(DiagnosticProviderEnumSchema.enum.Materials, () => {
					value.materials = source.value.materials;
				})
				.with(DiagnosticProviderEnumSchema.enum.Spaces, () => {
					value.spaces = source.value.spaces;
				})
				.with(DiagnosticProviderEnumSchema.enum.Atmospheres, () => {
					value.atmospheres = source.value.atmospheres;
				})
				.with(DiagnosticProviderEnumSchema.enum.RuleSets, () => {
					value.ruleSets = source.value.ruleSets;
				})
				.with(DiagnosticProviderEnumSchema.enum.Conditions, () => {
					value.conditions = source.value.conditions;
				})
				.with(DiagnosticProviderEnumSchema.enum.Influences, () => {
					value.influences = source.value.influences;
				})
				.with(DiagnosticProviderEnumSchema.enum.Translations, () => {
					value.translations = source.value.translations;
				})
				.with(DiagnosticProviderEnumSchema.enum.Start, () => {
					value.start = source.value.start;
				})
				.exhaustive();
		}

		const sourceItems = source.value.items;
		if (sourceItems === undefined) continue;
		for (const [key, item] of Object.entries(sourceItems)) {
			const previousPath = itemSourceById.get(key);
			if (previousPath !== undefined) {
				diagnostics.push({
					code: DiagnosticCodeEnumSchema.enum.SourceDuplicateRecord,
					severity: DiagnosticSeverityEnumSchema.enum.Error,
					path: [
						"items",
						key,
					],
					source: source.path,
					message: `Item ${key} is provided by more than one source fragment.`,
					entity: DiagnosticRecordEntityEnumSchema.enum.Item,
					key,
					sources: [
						previousPath,
						source.path,
					],
				});
				continue;
			}

			itemSourceById.set(key, source.path);
			itemById.set(key, item);
		}
	}

	value.items = Object.fromEntries(itemById);
	provenance.items = Object.fromEntries(itemSourceById);
	return {
		value,
		diagnostics,
		provenance,
	};
};

const readSourcePathFn = (
	path: DiagnosticPathSchema.Type,
	provenance: GameSourceProvenanceSchema.Type,
	itemSources: ReadonlyMap<string, string>,
) => {
	const [root, key] = path;
	if (root === "items") return typeof key === "string" ? itemSources.get(key) : undefined;
	if (root === "$schema") return provenance.schema?.path;
	const provider = DiagnosticProviderEnumSchema.safeParse(root);
	return provider.success ? provenance[provider.data] : undefined;
};

/**
 * Owns the only source-fragment to completed-game transition used by tests,
 * validation, and binary packing.
 */
export const compileGameSourcesFx = Effect.fn("compileGameSourcesFx")(function* (
	sources: ReadonlyArray<GameSourceFileSchema.Type>,
	skipValidation = false,
	resources?: ReadonlyArray<ResourceDescriptorSchema.Type>,
) {
	const assembly = assembleGameSourcesFn(sources);
	const parsed = GameConfigSchema.safeParse(assembly.value);
	const itemSources = new Map(Object.entries(assembly.provenance.items));
	const diagnostics: GameDiagnosticsSchema.Type = [
		...assembly.diagnostics,
	];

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
				source: readSourcePathFn(path, assembly.provenance, itemSources),
				message: issue.message,
				issueCode: issue.code,
			});
		}

		return {
			diagnostics,
			provenance: assembly.provenance,
		} satisfies GameCompilationResultSchema.Type;
	}

	if (!skipValidation) {
		diagnostics.push(
			...(yield* validateGameConfigFx({
				config: parsed.data,
				provenance: assembly.provenance,
			})),
		);
		if (resources !== undefined)
			diagnostics.push(
				...validateGameResourcesFn({
					config: prepareGameConfigFn(parsed.data),
					provenance: prepareGameSourceProvenanceFn(assembly.provenance),
					resources,
				}),
			);
	}

	return {
		config: parsed.data,
		diagnostics,
		provenance: assembly.provenance,
	} satisfies GameCompilationResultSchema.Type;
});
