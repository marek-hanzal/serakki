import { z } from "zod";
import { CursorSize } from "~/application-settings/constant/CursorSize";

/** Player preference in CSS pixels, independent of Serapack artwork and camera zoom. */
export const CursorSizeSchema = z.number().int().min(CursorSize.min).max(CursorSize.max);
export type CursorSizeSchema = typeof CursorSizeSchema;
export namespace CursorSizeSchema {
	export type Type = z.infer<CursorSizeSchema>;
}
