import { Effect, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { createDocumentRouteSessionFx as createGameDocumentRouteSessionFx } from "~/application-shell/fx/createDocumentRouteSessionFx";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";

/** Game's document route session over a host that provides Studio's services; retirement releases the current Board. */
export const createDocumentRouteSessionFx = Effect.fn("createDocumentRouteSessionFx")(function* ({
	context,
	router,
	retireCommandsFx = Effect.void,
}: createGameDocumentRouteSessionFx.Props) {
	const owner = yield* Effect.promise(() =>
		context.rendererRuntime.runPromise(
			Effect.gen(function* () {
				yield* ProjectRepository;
				yield* ProjectWriteAdmission;
				yield* StudioUnsavedChanges;
				yield* ProjectResourceUrls;
				return yield* StudioBoardGameResource;
			}),
		),
	);
	return yield* createGameDocumentRouteSessionFx({
		context,
		router,
		retireCommandsFx: retireCommandsFx.pipe(
			Effect.ensuring(
				owner.releaseCurrentFx.pipe(
					Effect.catchCause((cause) => {
						const failure = readExactCauseFailureFn(cause);
						// This Scope edge promotes an isolated rejection; every other Cause remains intact as the defect payload.
						return Effect.die(Option.isSome(failure) ? failure.value : cause);
					}),
				),
			),
		),
	});
});
