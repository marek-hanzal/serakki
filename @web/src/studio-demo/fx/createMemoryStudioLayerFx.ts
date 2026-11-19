import { Effect, Layer } from "effect";

import { StudioSessionLayer } from "~studio/authoring-session/layer/StudioSessionLayer";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { createMemoryProjectResourceUrlsFx } from "~web/studio-demo/fx/createMemoryProjectResourceUrlsFx";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { prepareProjectMaterialsFx } from "~studio/project-authoring/fx/prepareProjectMaterialsFx";
import { withBrowserImageProcessingFx } from "~studio/image-processing/fx/withBrowserImageProcessingFx";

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
	return Layer.mergeAll(
		Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
		StudioSessionLayer,
	).pipe(
		Layer.provideMerge(
			Layer.mergeAll(
				Layer.succeed(ProjectRepository, repository),
				Layer.succeed(ProjectResourceUrls, resourceUrls),
			),
		),
	);
});
