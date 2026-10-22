import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";
import type { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

/** One canonical memory resource admitted by the repository before URL presentation opens. */
export interface MemoryProjectResource {
	readonly identity: ProjectResourceUrls.Identity;
	readonly pack?: MemoryProjectResource["source"];
	/** Current pack token in detached URL admission snapshots; never a source-to-pack proof. */
	readonly packVersion?: string;
	readonly source:
		| {
				readonly url: MediaUrl;
				readonly download?: MediaUrl;
		  }
		| {
				readonly resource: ResourceSchema.Type;
		  }
		| {
				readonly path: string;
		  };
}
