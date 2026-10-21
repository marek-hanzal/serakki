import { Effect } from "effect";

import type { GameSourceFileSchema } from "~/game-config-source/schema/GameSourceFileSchema";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { readSerakkiVersionIncompatibilityFn } from "~/application-version/fn/readSerakkiVersionIncompatibilityFn";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { gameSourceSchemaDiagnosticsFn } from "~/game-config-source/fn/gameSourceSchemaDiagnosticsFn";

export namespace parseGameSourceFileFx {
	export interface Props {
		readonly path: string;
		readonly relative: string;
		readonly source: string;
	}

	export interface Result {
		readonly source?: GameSourceFileSchema.Type;
		readonly project?: ProjectSchema.Type;
		readonly projectIdentity?: {
			readonly packageId: string;
			readonly version: GameVersionSchema.Type;
		};
		readonly diagnostics: GameDiagnosticsSchema.Type;
	}
}

/** Admits the complete project snapshot without opening any resource body. */
export const parseGameSourceFileFx = Effect.fn("parseGameSourceFileFx")(
	({ path, relative, source }: parseGameSourceFileFx.Props) =>
		Effect.sync((): parseGameSourceFileFx.Result => {
			let json: unknown;
			try {
				json = JSON.parse(source);
			} catch (error) {
				return {
					diagnostics: [
						{
							code: DiagnosticCodeEnumSchema.enum.SourceJsonInvalid,
							severity: DiagnosticSeverityEnumSchema.enum.Error,
							path: [],
							source: path,
							message:
								error instanceof Error ? error.message : "Invalid JSON syntax.",
						},
					],
				};
			}
			if (relative !== "project.json")
				return {
					diagnostics: [
						{
							code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
							severity: DiagnosticSeverityEnumSchema.enum.Error,
							path: [],
							source: path,
							message: "Expected project.json.",
							issueCode: "game-project-path",
						},
					],
				};
			const parsed = ProjectSchema.safeParse(json);
			if (!parsed.success)
				return {
					diagnostics: gameSourceSchemaDiagnosticsFn(path, parsed.error),
				};
			const incompatibility = readSerakkiVersionIncompatibilityFn(
				"Studio project",
				parsed.data.serakki,
			);
			if (incompatibility !== undefined)
				return {
					diagnostics: [
						{
							code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
							severity: DiagnosticSeverityEnumSchema.enum.Error,
							path: [
								"serakki",
							],
							source: path,
							message: incompatibility.message,
							issueCode: "serakki-version-incompatible",
						},
					],
				};
			return {
				project: parsed.data,
				source: {
					path,
					value: parsed.data.config,
				},
				projectIdentity: {
					packageId: parsed.data.config.meta.id,
					version: formatVersionFn(parsed.data.version),
				},
				diagnostics: [],
			};
		}),
);
