import { projectDismissFn } from "~studio/project-authoring/serverfn/projectDismissFn";
import { Effect } from "effect";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { invokeProjectTransportFx } from "~studio/project-authoring/fx/invokeProjectTransportFx";
import { StudioProjectDirectories } from "~studio/project-authoring/service/StudioProjectDirectories";
/** Invalid catalog entries are backend data; opening a native directory is a separate host capability. */
export const createHttpStudioProjectDirectoriesFx = Effect.gen(function* () {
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
				requestMessage: "The blocked Studio project could not be removed from Recent.",
				responseMessage: "The Studio project dismissal response is invalid.",
			}),
	} satisfies StudioProjectDirectories.Service;
});
