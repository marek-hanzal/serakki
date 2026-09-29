import { match, P } from "ts-pattern";
import { Effect } from "effect";

import { GameSourceFileSchema } from "~/game-config-source/schema/GameSourceFileSchema";
import { GameFileSchema } from "~/game-config-source/schema/GameFileSchema";
import { ItemFileSchema } from "~/game-config-source/schema/ItemFileSchema";
import type { VersionSchema as GameVersionSchema } from "~/game-version/schema/VersionSchema";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { gameSourceSchemaDiagnosticsFn } from "~/game-config-source/fn/gameSourceSchemaDiagnosticsFn";

export namespace parseGameSourceFileFx {
	export interface Props {
		readonly path: string;
		readonly relative: string;
		readonly source: string;
	}

	export interface Result {
		readonly source?: GameSourceFileSchema.Type;
		readonly projectIdentity?: {
			readonly packageId: string;
			readonly version: GameVersionSchema.Type;
		};
		readonly diagnostics: GameDiagnosticsSchema.Type;
	}
}

/** Parses one in-memory JSON authoring fragment with source-aware diagnostics. */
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

			if (relative === "game.json") {
				const parsed = GameFileSchema.safeParse(json);
				if (!parsed.success)
					return {
						diagnostics: gameSourceSchemaDiagnosticsFn(path, parsed.error),
					};
				const { version, ...value } = parsed.data;
				return {
					source: {
						path,
						value,
					},
					projectIdentity: {
						packageId: value.meta.id,
						version: formatVersionFn(version),
					},
					diagnostics: [],
				};
			}
			const parsed = ItemFileSchema.safeParse(json);
			if (!parsed.success)
				return {
					diagnostics: gameSourceSchemaDiagnosticsFn(path, parsed.error),
				};
			const itemFile = parsed.data;
			const item = itemFile.item;
			const segments = relative.split("/");
			const expectedFilename = `${encodeGameProjectFileStemFn(item.uid)}.json`;
			const formatError = match(segments)
				.with(
					[
						"items",
						expectedFilename,
					],
					() => undefined,
				)
				.with(
					[
						"items",
						P.string,
					],
					() =>
						`Item UID ${JSON.stringify(item.uid)} requires filename ${JSON.stringify(expectedFilename)}.`,
				)
				.otherwise(() => "Expected items/<encoded uid>.json.");
			if (formatError !== undefined) {
				return {
					diagnostics: [
						{
							code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
							severity: DiagnosticSeverityEnumSchema.enum.Error,
							path: [
								"item",
							],
							source: path,
							message: formatError,
							issueCode: "game-project-path",
						},
					],
				};
			}

			return {
				source: {
					path,
					value: {
						$schema: itemFile.$schema,
						items: {
							[itemFile.item.uid]: itemFile.item,
						},
					},
				},
				diagnostics: [],
			};
		}),
);
