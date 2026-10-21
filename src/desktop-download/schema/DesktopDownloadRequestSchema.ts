import { z } from "zod";
import { DesktopDownloadSchema } from "./DesktopDownloadSchema";

/** Only the requested installer crosses this boundary; account identity comes from admission. */
export const DesktopDownloadRequestSchema = z.strictObject({
	file: DesktopDownloadSchema,
});
export type DesktopDownloadRequestSchema = typeof DesktopDownloadRequestSchema;
export namespace DesktopDownloadRequestSchema {
	export type Type = z.infer<DesktopDownloadRequestSchema>;
}
