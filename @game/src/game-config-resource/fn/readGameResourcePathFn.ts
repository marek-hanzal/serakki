import type { ResourceDescriptor } from "~/game-config-resource/type/ResourceDescriptor";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";

/** A compiled inventory selects flat portable files without directory discovery. */
export const readGameResourcePathFn = ({ uid, type }: Pick<ResourceDescriptor, "uid" | "type">) =>
	`${uid}.${readResourceExtensionFn(type)}`;
