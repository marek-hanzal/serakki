import { Effect } from "effect";
import { hc } from "hono/client";
import type { ProjectApi } from "~/project-authoring/http/ProjectApi";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { EditorProjectDirectories } from "~/project-authoring/service/EditorProjectDirectories";

/** Invalid catalog entries are backend data; opening a native directory is a separate host capability. */
export const createHttpEditorProjectDirectoriesFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	const client = hc<ProjectApi>(`${connection.baseUrl}/projects`, {
		fetch: connection.fetchFn,
	});
	return {
		dismissInvalidProjectFx: (root) =>
			invokeProjectTransportFx({
				readyFx: connection.readyFx,
				callFn: () =>
					client.dismiss
						.$post({
							json: {
								root,
							},
						})
						.then((response) => response.json()),
				operation: "dismiss-invalid-project",
				parseFn: () => undefined,
				requestMessage: "The blocked Editor project could not be removed from Recent.",
				responseMessage: "The Editor project dismissal response is invalid.",
			}),
	} satisfies EditorProjectDirectories.Service;
});
