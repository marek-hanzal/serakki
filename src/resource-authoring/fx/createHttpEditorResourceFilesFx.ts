import { Effect } from "effect";
import { z } from "zod";

import { hc } from "hono/client";
import type { ProjectApi } from "~/project-authoring/http/ProjectApi";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { EditorResourceFilesService } from "~/resource-authoring/service/EditorResourceFiles";

const resultSchema = z
	.object({
		project: ProjectPayloadSchema,
		resourceUids: IdSchema.array(),
	})
	.strict();

/** Browser and Electron upload the same File objects through the selected HTTP backend. */
export const createHttpEditorResourceFilesFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	const client = hc<ProjectApi>(`${connection.baseUrl}/projects`, {
		fetch: connection.fetchFn,
	});
	return {
		importResourcesFx: (props) =>
			invokeProjectTransportFx({
				readyFx: connection.readyFx,
				callFn: () => {
					const body = new FormData();
					for (const file of props.files) body.append("files", file, file.name);
					return client.resources.import
						.$post(
							{
								query: {
									projectId: JSON.stringify(props.projectId),
									type: props.type,
								},
							},
							{
								init: {
									body,
								},
							},
						)
						.then((response) => response.json());
				},
				operation: "upsert-resource",
				parseFn: (value) => resultSchema.parse(value),
				requestMessage: `The selected ${props.type} could not be imported.`,
				responseMessage: `The imported ${props.type} response is invalid.`,
			}),
		replaceResourceFx: (props) =>
			invokeProjectTransportFx({
				readyFx: connection.readyFx,
				callFn: () => {
					const body = new FormData();
					body.append("files", props.file, props.file.name);
					return client.resources["replace-file"]
						.$post(
							{
								query: {
									projectId: JSON.stringify(props.projectId),
									resourceUid: JSON.stringify(props.resourceUid),
									expectedRevision: String(props.expectedRevision),
									title: props.title,
									type: props.type,
								},
							},
							{
								init: {
									body,
								},
							},
						)
						.then((response) => response.json());
				},
				operation: "replace-resource",
				parseFn: (value) => ProjectPayloadSchema.parse(value),
				requestMessage: "The replacement resource could not be uploaded.",
				responseMessage: "The replacement resource response is invalid.",
			}),
	} satisfies EditorResourceFilesService;
});
