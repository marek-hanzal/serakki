// long-file: 367 lines; one project-resource tool family: audio and Artwork discovery, Artwork import, rename and rendering, and token-guarded batch deletion.
import { Effect } from "effect";
import { z } from "zod";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { readSingleLineValueFn } from "~/single-line-text/fn/readSingleLineValueFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { readArtworkCollectionResultFn } from "~studio/authoring-mcp/fn/readArtworkCollectionResultFn";
import { readAudioCollectionResultFn } from "~studio/authoring-mcp/fn/readAudioCollectionResultFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";
import type { readArtworkAtlasFx } from "~studio/authoring-mcp/fx/readArtworkAtlasFx";
import type { readArtworkPreviewFx } from "~studio/authoring-mcp/fx/readArtworkPreviewFx";
import { readCurrentProjectIdFx } from "~studio/authoring-mcp/fx/readCurrentProjectIdFx";
import { ArtworkAtlasInputSchema } from "~studio/authoring-mcp/schema/ArtworkAtlasInputSchema";
import { ArtworkCollectionInputSchema } from "~studio/authoring-mcp/schema/ArtworkCollectionInputSchema";
import { ArtworkImportInputSchema } from "~studio/authoring-mcp/schema/ArtworkImportInputSchema";
import { AudioCollectionInputSchema } from "~studio/authoring-mcp/schema/AudioCollectionInputSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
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
	}
}

const ArtworkPreviewInputSchema = z
	.object({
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

/** Artwork and audio discovery, Artwork import, rendering and rename, and batch resource deletion. */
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
				'Delete 1–4096 resources and visual sidecars in one authoring publication. Discover unused Artwork with artwork_collection({filter: "unused"}). Any missing or referenced resource rejects the whole batch. RESOURCE_IN_USE returns exact paths. Cleans audio assignments; requires current token.',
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
				"View Artwork as PNG (max 512 × 512) for the current project. Discover IDs with artwork_collection.",
			inputSchema: yield* createCatalogInputSchemaFx(ArtworkPreviewInputSchema),
		},
		async ({ artworkId }) =>
			runToolFn(
				readArtworkProjectIdFx().pipe(
					Effect.flatMap((projectId) => readPreviewFx(projectId, artworkId)),
					Effect.map((preview) => ({
						content: [
							{
								type: "text" as const,
								text: `Artwork ${readSingleLineValueFn(artworkId)} (image/png, ${preview.bytes.byteLength} bytes).`,
							},
							{
								type: "image" as const,
								data: preview.bytes.toString("base64"),
								mimeType: "image/png",
							},
						],
					})),
				),
			),
	);
	server.registerTool(
		"artwork_atlas",
		{
			annotations: StudioToolAnnotations.readOnly,
			description: "View 1–9 Artwork images in input order as a PNG grid.",
			inputSchema: yield* createCatalogInputSchemaFx(ArtworkAtlasInputSchema),
		},
		async ({ artworks }) =>
			runToolFn(
				readArtworkProjectIdFx().pipe(
					Effect.flatMap((projectId) => readAtlasFx(projectId, artworks)),
					Effect.map((atlas) => ({
						content: [
							{
								type: "text" as const,
								text: `Artwork atlas (${atlas.columns} x ${atlas.rows}, image/png, ${atlas.bytes.byteLength} bytes). Cells in row-major order:\n${artworks.map((artwork, index) => `${index + 1}. ${readSingleLineValueFn(artwork.artworkId)}`).join("\n")}`,
							},
							{
								type: "image" as const,
								data: atlas.bytes.toString("base64"),
								mimeType: "image/png",
							},
						],
					})),
				),
			),
	);
}, Effect.uninterruptible);
