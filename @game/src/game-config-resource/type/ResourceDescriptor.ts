import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

/** One path-typed source resource descriptor. */
export interface ResourceDescriptor {
	/** The exact resource ID derived from the filename basename. */
	readonly uid: IdSchema.Type;
	/** The semantic type owned by the source directory. */
	readonly type: ResourceTypeSchema.Type;
	/** The non-empty source path of this resource. */
	readonly path: string;
}
