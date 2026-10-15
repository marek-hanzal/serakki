import { projectDismissFn } from "~/project-authoring/serverfn/ProjectServerFns";
import { Effect } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { invokeProjectTransportFx } from "~/project-authoring/fx/invokeProjectTransportFx";
import { EditorProjectDirectories } from "~/project-authoring/service/EditorProjectDirectories";
/** Invalid catalog entries are backend data; opening a native directory is a separate host capability. */
export const createHttpEditorProjectDirectoriesFx = Effect.gen(function* () {
	const connection = yield* BackendConnection;
	return {
		dismissInvalidProjectFx: (root) =>
			invokeProjectTransportFx({
				readyFx: connection.readyFx,
				callFn: () =>
					projectDismissFn({
						fetch: connection.fetchFn,
						data: {
							root,
						},
					}),
				operation: "dismiss-invalid-project",
				parseFn: () => undefined,
				requestMessage: "The blocked Editor project could not be removed from Recent.",
				responseMessage: "The Editor project dismissal response is invalid.",
			}),
	} satisfies EditorProjectDirectories.Service;
});
