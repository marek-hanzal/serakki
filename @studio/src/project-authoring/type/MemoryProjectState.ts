import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";

/** One admitted memory project with exactly one admitted source per current resource version. */
export interface MemoryProjectState {
	readonly project: ProjectPayloadSchema.Type;
	readonly sources: ReadonlyMap<number, Pick<MemoryProjectResource, "source" | "pack">>;
}
