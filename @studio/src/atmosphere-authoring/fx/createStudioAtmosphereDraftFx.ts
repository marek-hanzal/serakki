import { Effect } from "effect";
import { createAtmosphereDraftFx } from "~studio/atmosphere-authoring/fx/createAtmosphereDraftFx";
import { readStudioProjectFx } from "~studio/authoring-session/fx/readStudioProjectFx";

export const createStudioAtmosphereDraftFx = Effect.fn("createStudioAtmosphereDraftFx")(function* (
	projectId: string,
) {
	const project = yield* readStudioProjectFx(projectId);
	return yield* createAtmosphereDraftFx({
		project,
	});
});
