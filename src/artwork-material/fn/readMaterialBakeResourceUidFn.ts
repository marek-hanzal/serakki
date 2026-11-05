import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";

/** Encode the authored identity once; generated roles remain readable in source and built filenames. */
export const readMaterialBakeResourceUidFn = (materialUid: string, channel: MaterialBake.Channel) =>
	`${encodeGameProjectFileStemFn(materialUid)}.material.${channel}`;
