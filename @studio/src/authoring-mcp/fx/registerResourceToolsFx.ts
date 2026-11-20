// long-file: 508 lines; one project-resource tool family: audio and Artwork discovery, Artwork import, rename and pinned rendering, and token-guarded batch deletion.
import { Effect, Result } from "effect";
import { isMatching } from "ts-pattern";
import { z } from "zod";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { formatMcpErrorFn } from "~studio/authoring-mcp/fn/formatMcpErrorFn";
import { readArtworkCollectionResultFn } from "~studio/authoring-mcp/fn/readArtworkCollectionResultFn";
import { readArtworkDownloadPinFn } from "~studio/authoring-mcp/fn/readArtworkDownloadPinFn";
import { readAudioCollectionResultFn } from "~studio/authoring-mcp/fn/readAudioCollectionResultFn";
import { readStaleProjectReadResultFn } from "~studio/authoring-mcp/fn/readStaleProjectReadResultFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";
import type { readArtworkAtlasFx } from "~studio/authoring-mcp/fx/readArtworkAtlasFx";
import type { readArtworkPreviewFx } from "~studio/authoring-mcp/fx/readArtworkPreviewFx";
import { readCurrentProjectIdFx } from "~studio/authoring-mcp/fx/readCurrentProjectIdFx";
import { ArtworkAtlasInputSchema } from "~studio/authoring-mcp/schema/ArtworkAtlasInputSchema";
import { ArtworkCollectionInputSchema } from "~studio/authoring-mcp/schema/ArtworkCollectionInputSchema";
import { ArtworkImportInputSchema } from "~studio/authoring-mcp/schema/ArtworkImportInputSchema";
import { AudioCollectionInputSchema } from "~studio/authoring-mcp/schema/AudioCollectionInputSchema";
import { ProjectDetailTokenSchema } from "~studio/authoring-mcp/schema/ProjectDetailTokenSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import type { StudioMcpRepositoryRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRepositoryRunPromiseFn";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectDataResourcesSchema } from "~studio/project-authoring/schema/ProjectDataResourcesSchema";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { downloadStudioArtworkFileFx } from "~studio/resource-authoring/fx/downloadStudioArtworkFileFx";
import { importStudioRemoteArtworkFx } from "~studio/resource-authoring/fx/importStudioRemoteArtworkFx";

export namespace registerResourceToolsFx {
	export interface Props
		extends Pick<
			StudioMcpConfigTools,
			"server" | "readProjectFx" | "writeProjectFx" | "notifyProjectChangedFn" | "runToolFn"
		> {
		readonly repository: OwnedStudioProjectRepository;
		readonly readProjectContextFn: () => string | undefined;
		readonly readPreviewFx: (
			projectId: string,
			artworkId: number,
		) => Effect.Effect<readArtworkPreviewFx.Result, unknown, never>;
		readonly readAtlasFx: (
			projectId: string,
			artworks: ArtworkAtlasInputSchema.Type["artworks"],
		) => Effect.Effect<readArtworkAtlasFx.Result, unknown, never>;
		readonly writeDownloadDiagnosticFx?: (body: string) => Effect.Effect<void, unknown, never>;
		readonly requestOrigin: string | undefined;
		readonly runPromiseFn: StudioMcpRepositoryRunPromiseFn;
	}
}

const ArtworkPreviewInputSchema = z
	.object({
		token: ProjectDetailTokenSchema,
		artworkId: IdSchema.describe("The exact Artwork UID returned by artwork_collection."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:artwork-preview-input",
		title: "Artwork preview tool input",
		description: "One existing Artwork resource in the currently open project.",
	});

const DeleteResourcesInputSchema = z
	.object({
		resourceUids: ProjectDataResourcesSchema.shape.resourceUids.describe(
			"1–4096 distinct exact resource UIDs; discover unused Artwork with artwork_collection({filter: 'unused'}).",
		),
		token: OpaqueIdSchema.describe(
			"Copy the token from the preceding authoring read or receipt.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:delete-resources-input",
		title: "Delete resources input",
		description:
			"Delete a resource batch in one publication; any missing or referenced resource rejects the entire batch.",
	});

const RenameArtworkInputSchema = z
	.object({
		artworkId: IdSchema.describe("The exact Artwork UID returned by artwork_collection."),
		title: ResourceMetadataSchema.shape.title,
		token: OpaqueIdSchema.describe(
			"Copy the token from the preceding authoring read or receipt.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:rename-artwork-input",
		title: "Rename Artwork tool input",
		description: "An Artwork title change guarded by the current project token.",
	});

const rejectResourceInUseFx = (cause: unknown) => {
	if (!(cause instanceof ProjectRepositoryError) || cause.resourceUsagePaths === undefined)
		return Effect.fail(cause);
	const paths = cause.resourceUsagePaths.slice(0, 20);
	const preview = paths.slice(0, 3);
	const hidden = cause.resourceUsagePaths.length - preview.length;
	const text = [
		`Studio operation failed: ${cause.message}`,
		...preview.map((path) => `- ${formatDiagnosticPathFn(path)}`),
		...(hidden > 0
			? [
					`${hidden} more reference path(s).`,
				]
			: []),
	].join("\n");
	return Effect.succeed({
		isError: true,
		structuredContent: {
			code: "RESOURCE_IN_USE",
			paths,
			omittedPaths: cause.resourceUsagePaths.length - paths.length,
		},
		content: [
			{
				type: "text" as const,
				text,
			},
		],
	});
};

/** Artwork and audio discovery, Artwork import, pinned rendering and rename, and batch resource deletion. */
export const registerResourceToolsFx = Effect.fn("registerResourceToolsFx")(function* ({
	server,
	readProjectFx,
	writeProjectFx,
	notifyProjectChangedFn,
	runToolFn,
	repository,
	readProjectContextFn,
	readPreviewFx,
	readAtlasFx,
	writeDownloadDiagnosticFx,
	requestOrigin,
	runPromiseFn,
}: registerResourceToolsFx.Props) {
	const readArtworkProjectIdFx = () =>
		Effect.gen(function* () {
			const projectId = yield* readCurrentProjectIdFx(readProjectContextFn);
			// Artwork needs project membership without cloning its detached config.
			const root = yield* repository.readProjectRootFx(projectId);
			if (root === null)
				return yield* Effect.fail(
					new Error(
						`The open Studio project ${readSingleLineValueFn(projectId)} no longer exists.`,
					),
				);
			return projectId;
		});
	const prepareArtworkForToolFx = <Value, Failure>(
		token: string | undefined,
		readFx: (projectId: string) => Effect.Effect<Value, Failure>,
		restartArguments: Partial<
			Pick<ArtworkCollectionInputSchema.Type, "query" | "filter" | "limit" | "page">
		> = {},
	) =>
		Effect.gen(function* () {
			if (token === undefined) {
				const value = yield* readFx(yield* readArtworkProjectIdFx());
				return () => ({
					kind: "image" as const,
					value,
				});
			}
			const restart = {
				name: "artwork_collection",
				arguments: restartArguments,
			};
			const before = yield* readProjectFx();
			const stale = readStaleProjectReadResultFn(token, before.token, restart);
			if (stale !== undefined)
				return () => ({
					kind: "stale" as const,
					result: stale,
				});
			const rendered = yield* Effect.result(readFx(before.projectId));
			const after = yield* repository.readProjectSnapshotFx(before.projectId);
			const publicationToken = isMatching(
				{
					status: "changed",
				},
				after,
			)
				? after.authoringToken
				: undefined;
			// The route can change while the snapshot read or callback runner settles.
			return () => {
				const changed = readStaleProjectReadResultFn(
					token,
					readProjectContextFn() === before.projectId ? publicationToken : undefined,
					restart,
				);
				if (changed !== undefined)
					return {
						kind: "stale" as const,
						result: changed,
					};
				return {
					kind: "image" as const,
					value: Result.getOrThrowWith(rendered, (failure) => failure),
				};
			};
		});
	server.registerTool(
		"audio_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find audio resource UIDs and titles with fuzzy search and pagination. Required type: music or sfx. Pass structuredContent.previous or structuredContent.continue directly to callTool.",
			inputSchema: yield* createCatalogInputSchemaFx(AudioCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => readAudioCollectionResultFn(project, input)),
				),
			),
	);
	server.registerTool(
		"delete_resources",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				'Delete 1–4096 resources and visual sidecars in one authoring publication. Discover unused Artwork with artwork_collection({filter: "unused"}). Any missing or referenced resource rejects the whole batch. RESOURCE_IN_USE returns exact paths. Cleans audio assignments and Note links; requires current token.',
			inputSchema: yield* createCatalogInputSchemaFx(DeleteResourcesInputSchema),
		},
		async ({ resourceUids, token }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					Effect.gen(function* () {
						yield* repository.deleteResourcesFx({
							projectId: project.projectId,
							expectedRevision: project.revision,
							resourceUids,
						});
						yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
						return {
							content: [
								{
									type: "text" as const,
									text: `Deleted ${resourceUids.length} resources.`,
								},
							],
							structuredContent: {
								resourceUids,
							},
						};
					}),
				).pipe(Effect.catch(rejectResourceInUseFx)),
			),
	);
	server.registerTool(
		"artwork_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Discover paged Artwork identities/types using Studio usage, Material channel (albedo, normal, roughness, metallic, specular, translucency, thickness, emissive, glow) and fuzzy-search filters. Use Preview or structuredContent.preview for an atlas, and structuredContent.previous/continue to change pages with the same filters.",
			inputSchema: yield* createCatalogInputSchemaFx(ArtworkCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => readArtworkCollectionResultFn(project, input)),
				),
			),
	);
	server.registerTool(
		"rename_artwork",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Rename Artwork metadata with the current token; preserves UID/image/references. Empty title, missing or non-Artwork ID reject.",
			inputSchema: yield* createCatalogInputSchemaFx(RenameArtworkInputSchema),
		},
		async ({ artworkId, title, token }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					Effect.gen(function* () {
						const artwork = project.resources.find(({ uid }) => uid === artworkId);
						if (artwork?.type !== "artwork")
							return yield* Effect.fail(
								new Error(
									`Artwork ${artworkId} does not exist in the open project.`,
								),
							);
						yield* repository.saveResourceMetadataFx({
							projectId: project.projectId,
							resourceUid: artworkId,
							title,
							expectedRevision: project.revision,
						});
						yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
						return [
							"Renamed Artwork.",
							`Artwork UID: ${artworkId}`,
							`Title: ${JSON.stringify(title)}`,
						].join("\n");
					}),
				),
			),
	);
	server.registerTool(
		"artwork_import",
		{
			annotations: {
				...StudioToolAnnotations.create,
				openWorldHint: true,
			},
			description:
				"Import a ChatGPT-provided square image as new Artwork using its top-level file object and current project token. Downloads the temporary HTTPS URL; Studio import creates a fresh UID and converts to lossless AVIF. Success returns structuredContent.artworkId and structuredContent.token for preview or rename. Does not assign it to an Item.",
			inputSchema: yield* createCatalogInputSchemaFx(ArtworkImportInputSchema),
			_meta: {
				"openai/fileParams": [
					"file",
				],
			},
		},
		async (input) =>
			runToolFn(
				Effect.gen(function* () {
					const publication = yield* readProjectFx();
					if (publication.token !== input.token)
						return yield* Effect.fail(
							new ProjectRepositoryError({
								operation: "upsert-resource",
								reason: "snapshot-conflict",
								message:
									"The open project no longer matches this token. Repeat the authoring read before importing.",
							}),
						);
					const bytes = yield* downloadStudioArtworkFileFx(
						input.file.download_url,
						writeDownloadDiagnosticFx,
					);
					return yield* writeProjectFx(input.token, (project) =>
						Effect.gen(function* () {
							const imported = yield* importStudioRemoteArtworkFx({
								input: {
									file: input.file,
									revision: project.revision,
								},
								downloadBytesFx: () => Effect.succeed(bytes),
								isProjectCurrentFn: () =>
									readProjectContextFn() === project.projectId,
								projectId: project.projectId,
								repository,
							});
							yield* notifyProjectChangedFx(
								notifyProjectChangedFn,
								project.projectId,
							);
							return {
								content: [
									{
										type: "text" as const,
										text: `Imported Artwork ${JSON.stringify(imported.resource.title)}. Artwork UID: ${imported.resource.uid}. Source file ID: ${input.file.file_id}.`,
									},
								],
								structuredContent: {
									artworkId: imported.resource.uid,
								},
							};
						}),
					);
				}),
			),
	);
	server.registerTool(
		"artwork_preview",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"View Artwork as PNG (max 512 × 512) and a public URL for the current project/listener. Discover IDs with artwork_collection.",
			inputSchema: yield* createCatalogInputSchemaFx(ArtworkPreviewInputSchema),
		},
		async ({ artworkId, token }) => {
			try {
				const admitArtworkFn = await runPromiseFn(
					prepareArtworkForToolFx(
						token,
						(projectId) => readPreviewFx(projectId, artworkId),
						{
							query: String(artworkId),
						},
					),
				);
				const result = admitArtworkFn();
				if (
					isMatching(
						{
							kind: "stale",
						},
						result,
					)
				)
					return result.result;
				const preview = result.value;
				const url =
					requestOrigin === undefined
						? undefined
						: new URL(
								`/api/artworks/${encodeURIComponent(artworkId)}/preview`,
								requestOrigin,
							);
				if (token !== undefined)
					url?.searchParams.set("pin", readArtworkDownloadPinFn(token));
				return {
					content: [
						{
							type: "text" as const,
							text: `Artwork ${readSingleLineValueFn(artworkId)} (image/png, ${preview.bytes.byteLength} bytes).${url === undefined ? "" : ` Download: ${url.href}`}`,
						},
						{
							type: "image" as const,
							data: preview.bytes.toString("base64"),
							mimeType: "image/png",
						},
					],
				};
			} catch (cause) {
				return {
					isError: true,
					content: [
						{
							type: "text" as const,
							text: `Studio operation failed: ${formatMcpErrorFn(cause)}`,
						},
					],
				};
			}
		},
	);
	server.registerTool(
		"artwork_atlas",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"View 1–9 Artwork images in input order as a PNG grid and public URL. On STALE_PROJECT_SNAPSHOT, pass structuredContent.restart to callTool.",
			inputSchema: yield* createCatalogInputSchemaFx(ArtworkAtlasInputSchema),
		},
		async ({ artworks, token, collection }) => {
			try {
				const admitArtworkFn = await runPromiseFn(
					prepareArtworkForToolFx(
						token,
						(projectId) => readAtlasFx(projectId, artworks),
						collection === undefined
							? undefined
							: {
									...collection,
									page: 1,
								},
					),
				);
				const result = admitArtworkFn();
				if (
					isMatching(
						{
							kind: "stale",
						},
						result,
					)
				)
					return result.result;
				const atlas = result.value;
				const url =
					requestOrigin === undefined
						? undefined
						: new URL("/api/artworks/atlas", requestOrigin);
				url?.searchParams.set("artworks", JSON.stringify(artworks));
				if (token !== undefined)
					url?.searchParams.set("pin", readArtworkDownloadPinFn(token));
				return {
					content: [
						{
							type: "text" as const,
							text: `Artwork atlas (${atlas.columns} x ${atlas.rows}, image/png, ${atlas.bytes.byteLength} bytes). Cells in row-major order:\n${artworks.map((artwork, index) => `${index + 1}. ${readSingleLineValueFn(artwork.artworkId)}`).join("\n")}${url === undefined ? "" : `\nDownload: ${url.href}`}`,
						},
						{
							type: "image" as const,
							data: atlas.bytes.toString("base64"),
							mimeType: "image/png",
						},
					],
				};
			} catch (cause) {
				return {
					isError: true,
					content: [
						{
							type: "text" as const,
							text: `Studio operation failed: ${formatMcpErrorFn(cause)}`,
						},
					],
				};
			}
		},
	);
}, Effect.uninterruptible);
