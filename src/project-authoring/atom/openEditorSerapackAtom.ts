import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { openEditorSerapackFx } from "~/project-authoring/fx/openEditorSerapackFx";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

/** Keeps an admitted Editor open/import command alive through navigation. */
export const openEditorSerapackAtom = RendererRuntime.runSync(
	Effect.map(
		Effect.all([
			ProjectRepository,
			EditorProjectHost,
		]),
		([repository, host]) =>
			Atom.fn(
				(packageId: string) =>
					openEditorSerapackFx(packageId).pipe(
						Effect.provideService(ProjectRepository, repository),
						Effect.provideService(EditorProjectHost, host),
					),
				{
					concurrent: true,
				},
			),
	),
);
