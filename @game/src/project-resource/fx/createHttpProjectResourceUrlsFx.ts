import { Effect } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { readProjectResourceUrlFn } from "~/project-resource/fn/readProjectResourceUrlFn";
import type { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

/** HTTP URLs retain exact resource version identity independently of presentation scopes. */
export const createHttpProjectResourceUrlsFx = ({ baseUrl }: Pick<BackendConnection, "baseUrl">) =>
	Effect.succeed({
		openSessionFx: (projectId) =>
			Effect.succeed({
				readUrlFn: (identity) => {
					if (identity.projectId !== projectId)
						throw new Error("Resource identity belongs to a different project.");
					return readProjectResourceUrlFn({
						...identity,
						apiBaseUrl: baseUrl,
					});
				},
			}),
	} satisfies ProjectResourceUrls);
