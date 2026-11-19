import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import { Effect } from "effect";
import { withStudioResourceUploadsFx } from "~studio/resource-authoring/fx/withStudioResourceUploadsFx";
import { z } from "zod";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { executeStudioProjectRepositoryFx } from "~studio/project-authoring/fx/executeStudioProjectRepositoryFx";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { type LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { BackendRequest } from "~studio/application-backend/service/BackendRequest";
import { runLocalBackendFn } from "~studio/application-backend/runtime/runLocalBackendFn";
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
				projectId: OpaqueIdSchema,
				type: ResourceTypeSchema.exclude([
					"material",
				]),
			})
			.strict(),
	);

export const handleResourceImportFn = async (admitted: {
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
				const result = yield* executeStudioProjectRepositoryFx(
					"upsert-resource",
					backend.ownership,
					backend.diagnostics,
					Effect.succeed(request),
					(_repo, props) =>
						backend.sourceTransfers.withPermits(1)(
							withStudioResourceUploadsFx({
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
