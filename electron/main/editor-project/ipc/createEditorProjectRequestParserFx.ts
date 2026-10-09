import type { EditorResourceOptimization } from "~/resource-authoring/service/EditorResourceOptimization";
import { ProjectResourceReplacementSchema } from "~/project-authoring/schema/ProjectResourceReplacementSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { Effect } from "effect";
import { z } from "zod";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { EditorProjectTransport } from "~electron/contract/editor/EditorProjectTransport";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";

import { parseEditorProjectIpcRequestFx } from "./parseEditorProjectIpcRequestFx";

const refreshProjectSchema = z
	.object({
		projectId: IdSchema,
		allowProjectIdChange: z.boolean(),
	})
	.strict();

const saveBuildVersionSchema = z
	.object({
		version: VersionPartsSchema,
		projectId: IdSchema,
	})
	.strict();
const buildProjectSchema = z
	.object({
		projectId: IdSchema,
		reuseCurrent: z.boolean().optional(),
	})
	.strict();
const readProjectBuildSchema = z
	.object({
		contentHash: z.string().regex(/^[a-f0-9]{64}$/),
		expectedRevision: z.number().int().nonnegative(),
		projectId: IdSchema,
	})
	.strict();
const upsertItemSchema = z
	.object({
		expectedRevision: z.number().int().nonnegative().optional(),
		projectId: IdSchema,
		item: ItemSchema,
	})
	.strict();
const deleteItemSchema = z
	.object({
		projectId: IdSchema,
		itemUid: IdSchema,
		expectedRevision: z.number().int().nonnegative(),
		force: z.boolean(),
	})
	.strict();
const deleteResourceSchema = z
	.object({
		expectedRevision: z.number().int().nonnegative(),
		projectId: IdSchema,
		resourceUid: IdSchema,
	})
	.strict();
const saveResourceMetadataSchema = deleteResourceSchema.extend({
	title: ResourceMetadataSchema.shape.title,
});
const optimizeResourcesSchema = z
	.object({
		expectedRevision: z.number().int().nonnegative(),
		projectId: IdSchema,
		resourceUids: IdSchema.array()
			.min(1)
			.refine((ids) => new Set(ids).size === ids.length, {
				message: "Resource IDs must be unique.",
			}),
		type: z.literal("sfx"),
	})
	.strict();
const replaceConfigSchema = z
	.object({
		projectId: IdSchema,
		expectedRevision: z.number().int().nonnegative(),
		config: GameConfigSchema,
	})
	.strict();
const replaceResourceSchema = z
	.object({
		resourceUid: IdSchema,
		expectedRevision: z.number().int().nonnegative(),
		projectId: IdSchema,
		resource: ProjectResourceReplacementSchema,
	})
	.strict();
const importResourcesSchema = z
	.object({
		files: z
			.object({
				name: z.string().min(1),
				path: z.string().min(1),
			})
			.strict()
			.array()
			.min(1),
		projectId: IdSchema,
		type: z.enum([
			"artwork",
			"image",
			"music",
			"sfx",
		]),
	})
	.strict();
/** Creates the feature-owned validator capability used by the Electron IPC adapter. */
export const createEditorProjectRequestParserFx = Effect.fn("createEditorProjectRequestParserFx")(
	() =>
		Effect.succeed({
			parseImportResourcesFx: (
				candidate: unknown,
			): Effect.Effect<
				EditorProjectTransport.ImportResourcesRequest,
				ProjectRepositoryError,
				never
			> =>
				parseEditorProjectIpcRequestFx("upsert-resource", importResourcesSchema, candidate),
			parseSaveBuildVersionFx: (candidate: unknown) =>
				parseEditorProjectIpcRequestFx(
					"save-build-version",
					saveBuildVersionSchema,
					candidate,
				),
			parseBuildProjectFx: (candidate: unknown) =>
				parseEditorProjectIpcRequestFx("build-project", buildProjectSchema, candidate),
			parseReadProjectBuildFx: (candidate: unknown) =>
				parseEditorProjectIpcRequestFx(
					"read-project-build",
					readProjectBuildSchema,
					candidate,
				),
			parseCreateProjectFx: (candidate: unknown) =>
				parseEditorProjectIpcRequestFx("create-project", IdSchema, candidate),
			parseRefreshProjectFx: (candidate: unknown) =>
				parseEditorProjectIpcRequestFx("refresh-project", refreshProjectSchema, candidate),
			parseProjectIdFx: (candidate: unknown) =>
				parseEditorProjectIpcRequestFx("read-project", IdSchema, candidate),
			parseDeleteProjectIdFx: (candidate: unknown) =>
				parseEditorProjectIpcRequestFx("delete-project", IdSchema, candidate),
			parseDismissInvalidProjectRootFx: (candidate: unknown) =>
				parseEditorProjectIpcRequestFx(
					"dismiss-invalid-project",
					z.string().min(1),
					candidate,
				),
			parseProjectRootFx: (candidate: unknown) =>
				parseEditorProjectIpcRequestFx(
					"open-project-directory",
					z.string().min(1),
					candidate,
				),
			parseDeleteItemFx: (
				candidate: unknown,
			): Effect.Effect<ProjectRepository.DeleteItemProps, ProjectRepositoryError, never> =>
				parseEditorProjectIpcRequestFx("delete-item", deleteItemSchema, candidate),
			parseSaveResourceMetadataFx: (
				candidate: unknown,
			): Effect.Effect<
				ProjectRepository.SaveResourceMetadataProps,
				ProjectRepositoryError,
				never
			> =>
				parseEditorProjectIpcRequestFx(
					"save-resource-metadata",
					saveResourceMetadataSchema,
					candidate,
				),
			parseDeleteResourceFx: (
				candidate: unknown,
			): Effect.Effect<
				ProjectRepository.DeleteResourceProps,
				ProjectRepositoryError,
				never
			> => parseEditorProjectIpcRequestFx("delete-resource", deleteResourceSchema, candidate),
			parseOptimizeResourcesFx: (
				candidate: unknown,
			): Effect.Effect<
				EditorResourceOptimization.OptimizeResourcesProps,
				ProjectRepositoryError,
				never
			> =>
				parseEditorProjectIpcRequestFx(
					"optimize-resources",
					optimizeResourcesSchema,
					candidate,
				),
			parseReplaceConfigFx: (
				candidate: unknown,
			): Effect.Effect<ProjectRepository.ReplaceConfigProps, ProjectRepositoryError, never> =>
				parseEditorProjectIpcRequestFx("replace-config", replaceConfigSchema, candidate),
			parseReplaceResourceFx: (
				candidate: unknown,
			): Effect.Effect<
				ProjectRepository.ReplaceResourceProps,
				ProjectRepositoryError,
				never
			> =>
				parseEditorProjectIpcRequestFx(
					"replace-resource",
					replaceResourceSchema,
					candidate,
				),
			parseUpsertItemFx: (
				candidate: unknown,
			): Effect.Effect<ProjectRepository.UpsertItemProps, ProjectRepositoryError, never> =>
				parseEditorProjectIpcRequestFx("upsert-item", upsertItemSchema, candidate),
		} as const),
);
