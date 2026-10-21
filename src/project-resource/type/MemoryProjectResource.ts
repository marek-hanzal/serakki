import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";
import type { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

/** One canonical memory resource admitted by the repository before URL presentation opens. */
export interface MemoryProjectResource {
	readonly identity: ProjectResourceUrls.Identity;
	readonly pack?: MemoryProjectResource["source"];
	readonly source:
		| {
				readonly url: MediaUrl;
		  }
		| {
				readonly resource: ResourceSchema.Type;
		  }
		| {
				readonly path: string;
		  };
}
