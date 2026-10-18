import { Effect } from "effect";
import { z } from "zod";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { EditorResourceFilesService } from "~/resource-authoring/service/EditorResourceFiles";
import { ResourceImportLimit } from "~/resource-authoring/constant/ResourceImportLimit";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
const resultSchema = z
	.object({
		project: ProjectPayloadSchema,
		resourceUids: IdSchema.array(),
	})
	.strict();
/** Browser and Electron upload the same File objects through the selected HTTP backend. */
export const createHttpEditorResourceFilesFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	return {
		types: [
			"artwork",
			"image",
			"music",
			"sfx",
		],
		importResourcesFx: (props) =>
			props.files.length > ResourceImportLimit
				? Effect.fail(
						new ProjectRepositoryError({
							operation: "upsert-resource",
							message: `Select at most ${ResourceImportLimit} files to import.`,
						}),
					)
				: invokeProjectTransportFx({
						readyFx: connection.readyFx,
						callFn: async () => {
							const body = new FormData();
							for (const file of props.files) body.append("files", file, file.name);
							const search = new URLSearchParams({
								metadata: JSON.stringify({
									projectId: props.projectId,
									type: props.type,
								}),
							});
							const response = await connection.fetchFn(
								`${connection.baseUrl}/editor/resources/import?${search}`,
								{
									method: "POST",
									body,
								},
							);
							if (!response.ok) throw response;
							return response.json();
						},
						operation: "upsert-resource",
						parseFn: (value) => resultSchema.parse(value),
						requestMessage: `The selected ${props.type} could not be imported.`,
						responseMessage: `The imported ${props.type} response is invalid.`,
					}),
		replaceResourceFx: (props) =>
			invokeProjectTransportFx({
				readyFx: connection.readyFx,
				callFn: async () => {
					const body = new FormData();
					body.append("files", props.file, props.file.name);
					const search = new URLSearchParams({
						metadata: JSON.stringify({
							projectId: props.projectId,
							resourceUid: props.resourceUid,
							expectedRevision: props.expectedRevision,
							title: props.title,
							type: props.type,
						}),
					});
					const response = await connection.fetchFn(
						`${connection.baseUrl}/editor/resources/replace?${search}`,
						{
							method: "POST",
							body,
						},
					);
					if (!response.ok) throw response;
					return response.json();
				},
				operation: "replace-resource",
				parseFn: (value) => ProjectPayloadSchema.parse(value),
				requestMessage: "The replacement resource could not be uploaded.",
				responseMessage: "The replacement resource response is invalid.",
			}),
	} satisfies EditorResourceFilesService;
});
