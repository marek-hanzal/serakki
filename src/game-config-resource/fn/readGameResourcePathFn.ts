import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { ResourceDescriptorSchema } from "../schema/ResourceDescriptorSchema";

/** A compiled inventory selects flat portable files without directory discovery. */
export const readGameResourcePathFn = ({
	uid,
	type,
}: Pick<ResourceDescriptorSchema.Type, "uid" | "type">) =>
	`${encodeGameProjectFileStemFn(uid)}.${type === "music" || type === "sfx" ? "ogg" : "avif"}`;
