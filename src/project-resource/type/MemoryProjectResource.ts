import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";
import type { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

/** One canonical memory resource admitted by the repository before URL presentation opens. */
export interface MemoryProjectResource {
	readonly identity: ProjectResourceUrls.Identity;
	readonly source:
		| {
				readonly url: string;
		  }
		| {
				readonly resource: ResourceSchema.Type;
		  }
		| {
				readonly path: string;
		  };
}
