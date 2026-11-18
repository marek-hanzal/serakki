import { Effect, Layer } from "effect";

import { StudioLayer } from "~/authoring-session/layer/StudioLayer";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createMemoryProjectResourceUrlsFx } from "~/project-resource/fx/createMemoryProjectResourceUrlsFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { prepareProjectMaterialsFx } from "~/project-authoring/fx/prepareProjectMaterialsFx";
import { withBrowserImageProcessingFx } from "~/image-processing/fx/withBrowserImageProcessingFx";

export namespace createMemoryStudioLayerFx {
	export interface Props extends createMemoryProjectRepositoryFx.Props {
		readonly createObjectUrlFn: createMemoryProjectResourceUrlsFx.Props["createObjectUrlFn"];
		readonly revokeObjectUrlFn: createMemoryProjectResourceUrlsFx.Props["revokeObjectUrlFn"];
	}
}

/** Admits one memory store before installing the document host; diagnostics and registry remain host-selected. */
export const createMemoryStudioLayerFx = Effect.fn("createMemoryStudioLayerFx")(function* (
	props: createMemoryStudioLayerFx.Props,
) {
	const repository = yield* createMemoryProjectRepositoryFx({
		...props,
		prepareMaterialsFx:
			props.prepareMaterialsFx ??
			((candidate) => withBrowserImageProcessingFx(prepareProjectMaterialsFx(candidate))),
	});
	const resourceUrls = yield* createMemoryProjectResourceUrlsFx({
		captureSourcesFn: repository.captureResourceSourcesFn,
		createObjectUrlFn: props.createObjectUrlFn,
		revokeObjectUrlFn: props.revokeObjectUrlFn,
	});
	return StudioLayer.pipe(
		Layer.provideMerge(
			Layer.mergeAll(
				Layer.succeed(ProjectRepository, repository),
				Layer.succeed(ProjectResourceUrls, resourceUrls),
			),
		),
	);
});
