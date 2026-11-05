import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { ResourceDescriptorSchema } from "../schema/ResourceDescriptorSchema";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";

/** A compiled inventory selects flat portable files without directory discovery. */
export const readGameResourcePathFn = ({
	uid,
	type,
}: Pick<ResourceDescriptorSchema.Type, "uid" | "type">) =>
	`${type === "material" ? uid : encodeGameProjectFileStemFn(uid)}.${readResourceExtensionFn(type, uid)}`;
