import type { ResourceSchema } from "~studio/game-config-resource/schema/ResourceSchema";
import type { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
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
		  }
		| {
				readonly resource: ResourceSchema.Type;
		  }
		| {
				readonly path: string;
		  };
}

export namespace MemoryProjectResource {
	export interface DetachedBinary extends ResourceSchema.Type {
		readonly bytes: Uint8Array<ArrayBuffer>;
	}

	export type AdmittedSource =
		| Exclude<
				MemoryProjectResource["source"],
				{
					readonly resource: ResourceSchema.Type;
				}
		  >
		| {
				readonly readResourceFn: () => DetachedBinary;
		  };

	export type ReadSourceFn = (
		identity: ProjectResourceUrls.Identity,
	) => AdmittedSource | undefined;
}
