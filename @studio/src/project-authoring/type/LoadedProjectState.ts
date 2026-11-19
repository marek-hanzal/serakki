import type { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { ProjectState } from "~studio/project-authoring/type/ProjectState";

/** One operation's canonical snapshot with its native location. Never retained as another store. */
export interface LoadedProjectState
	extends ProjectState,
		createMemoryProjectRepositoryFx.Snapshot {}
