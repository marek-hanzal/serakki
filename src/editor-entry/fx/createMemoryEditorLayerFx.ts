import { Effect, Layer } from "effect";

import { EditorLayer } from "~/authoring-session/layer/EditorLayer";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createMemoryProjectResourceUrlsFx } from "~/project-resource/fx/createMemoryProjectResourceUrlsFx";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

export namespace createMemoryEditorLayerFx {
	export interface Props extends createMemoryProjectRepositoryFx.Props {
		readonly createObjectUrlFn: createMemoryProjectResourceUrlsFx.Props["createObjectUrlFn"];
		readonly revokeObjectUrlFn: createMemoryProjectResourceUrlsFx.Props["revokeObjectUrlFn"];
	}
}

/** Admits one memory store before installing the document host; diagnostics and registry remain host-selected. */
export const createMemoryEditorLayerFx = Effect.fn("createMemoryEditorLayerFx")(function* (
	props: createMemoryEditorLayerFx.Props,
) {
	const repository = yield* createMemoryProjectRepositoryFx(props);
	const resourceUrls = yield* createMemoryProjectResourceUrlsFx({
		readResourcesFn: repository.readResourcesFn,
		createObjectUrlFn: props.createObjectUrlFn,
		revokeObjectUrlFn: props.revokeObjectUrlFn,
	});
	return EditorLayer.pipe(
		Layer.provideMerge(
			Layer.mergeAll(
				Layer.succeed(ProjectRepository, repository),
				Layer.succeed(ProjectResourceUrls, resourceUrls),
			),
		),
	);
});
