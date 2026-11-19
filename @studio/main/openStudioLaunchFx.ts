import { Effect } from "effect";
import { encodeRouteIdFn } from "~studio/application-shell/fn/encodeRouteIdFn";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import type { readApplicationLaunchFx } from "./readApplicationLaunchFx";

/** Resolve and validate one launch against the accepted project, without editing authored Start. */
export const openStudioLaunchFx = Effect.fn("openStudioLaunchFx")(
	(
		repository: Pick<OwnedStudioProjectRepository, "openProjectFx">,
		origin: string,
		studio: readApplicationLaunchFx.Studio,
	) =>
		Effect.gen(function* () {
			const project = yield* repository.openProjectFx({
				root: studio.root,
			});
			if (
				studio.space !== undefined &&
				!project.config.spaces?.some((space) => space.uid === studio.space)
			)
				return yield* Effect.fail(
					new Error(`Studio Space does not exist: ${studio.space}`),
				);
			const url = new URL(
				`/desktop/studio/${encodeURIComponent(encodeRouteIdFn(project.projectId))}/board`,
				origin,
			);
			if (studio.space !== undefined) url.searchParams.set("space", String(studio.space));
			if (studio.paused) url.searchParams.set("paused", "true");
			url.searchParams.set("launch", studio.launch);
			return url.href;
		}),
);
