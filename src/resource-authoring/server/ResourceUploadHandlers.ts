import { ProjectBackend } from "~/project-authoring/service/ProjectBackend";
import { stat } from "node:fs/promises";
import { Effect } from "effect";
import { withEditorResourceUploadsFx } from "~/resource-authoring/fx/withEditorResourceUploadsFx";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { executeEditorProjectRepositoryFx } from "~/project-authoring/fx/executeEditorProjectRepositoryFx";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import {
	type LocalBackend,
	BackendRequest,
} from "~/application-backend/service/ApplicationBackend";
import { runLocalBackendFn } from "~/application-backend/server/runLocalBackendFn";
const importResourcesSchema = z
	.string()
	.transform((value, context) => {
		try {
			return JSON.parse(value);
		} catch {
			context.addIssue({
				code: "custom",
				message: "Invalid upload metadata.",
			});
			return z.NEVER;
		}
	})
	.pipe(
		z
			.object({
				projectId: IdSchema,
				type: ResourceTypeSchema,
			})
			.strict(),
	);
const replaceResourceFileSchema = z
	.string()
	.transform((value, context) => {
		try {
			return JSON.parse(value);
		} catch {
			context.addIssue({
				code: "custom",
				message: "Invalid upload metadata.",
			});
			return z.NEVER;
		}
	})
	.pipe(
		z
			.object({
				projectId: IdSchema,
				resourceUid: IdSchema,
				expectedRevision: z.coerce.number().int().nonnegative(),
				title: ResourceMetadataSchema.shape.title,
				type: z.enum([
					"artwork",
					"image",
				]),
			})
			.strict(),
	);
export const ResourceImportHandler = async (admitted: {
	readonly local: LocalBackend;
	readonly request: Request;
}) => {
	const parsed = importResourcesSchema.safeParse(
		new URL(admitted.request.url).searchParams.get("metadata"),
	);
	if (!parsed.success)
		return new Response("Invalid resource import.", {
			status: 400,
		});
	const data = parsed.data;
	return Response.json(
		await runLocalBackendFn(
			admitted,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"upsert-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(_repo, props) =>
						backend.sourceTransfers.withPermits(1)(
							withEditorResourceUploadsFx({
								request: backendRequest.request,
								operation: "upsert-resource",
								useFx: (files) =>
									backend
										.importResourcesFx({
											projectId: props.projectId,
											type: props.type,
											files,
										})
										.pipe(
											Effect.map((result) => ({
												...result,
												project: serializeProjectFn(result.project),
											})),
										),
							}),
						),
				);
				if (result.type === "success")
					backend.notifyProjectChangedFn(
						request.projectId,
						backendRequest.clientId,
						backendRequest.clientGeneration,
					);
				return result;
			}),
			{
				events: false,
				settle: true,
			},
		),
	);
};
export const ResourceReplaceHandler = async (admitted: {
	readonly local: LocalBackend;
	readonly request: Request;
}) => {
	const parsed = replaceResourceFileSchema.safeParse(
		new URL(admitted.request.url).searchParams.get("metadata"),
	);
	if (!parsed.success)
		return new Response("Invalid resource replacement.", {
			status: 400,
		});
	const data = parsed.data;
	return Response.json(
		await runLocalBackendFn(
			admitted,
			Effect.gen(function* () {
				const backendRequest = yield* BackendRequest;
				const backend = yield* ProjectBackend;
				const request = data;
				const result = yield* executeEditorProjectRepositoryFx(
					"replace-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(repo, props) =>
						backend.sourceTransfers.withPermits(1)(
							withEditorResourceUploadsFx({
								request: backendRequest.request,
								operation: "replace-resource",
								useFx: (files) =>
									Effect.gen(function* () {
										const file = files[0];
										if (file === undefined || files.length !== 1)
											return yield* Effect.fail(
												new ProjectRepositoryError({
													operation: "replace-resource",
													message:
														"Select exactly one replacement resource.",
												}),
											);
										const metadata = yield* Effect.tryPromise({
											try: () => stat(file.path),
											catch: (cause) =>
												new ProjectRepositoryError({
													operation: "replace-resource",
													message:
														"The uploaded resource could not be inspected.",
													cause,
												}),
										});
										const project = yield* repo.replaceResourceFx({
											projectId: props.projectId,
											expectedRevision: props.expectedRevision,
											resourceUid: props.resourceUid,
											resource: {
												uid: props.resourceUid,
												type: props.type,
												title: props.title,
												path: file.path,
												size: metadata.size,
											},
										});
										return serializeProjectFn(project);
									}),
							}),
						),
				);
				if (result.type === "success")
					backend.notifyProjectChangedFn(
						request.projectId,
						backendRequest.clientId,
						backendRequest.clientGeneration,
					);
				return result;
			}),
			{
				events: false,
				settle: true,
			},
		),
	);
};
