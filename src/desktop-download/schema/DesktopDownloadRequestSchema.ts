import { z } from "zod";
import { DesktopDownloadSchema } from "./DesktopDownloadSchema";

/** Source is reported navigation context, never authorization or proof of transfer completion. */
export const DesktopDownloadRequestSchema = z.strictObject({
	file: DesktopDownloadSchema,
	source: z
		.string()
		.min(1)
		.max(2048)
		.regex(/^\/(?!\/)[^?#\s]*$/),
});
export type DesktopDownloadRequestSchema = typeof DesktopDownloadRequestSchema;
export namespace DesktopDownloadRequestSchema {
	export type Type = z.infer<DesktopDownloadRequestSchema>;
}
