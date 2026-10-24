import { z } from "zod";

/** Only the published installer matrix can select a CDN object or an edition grant. */
export const DesktopDownloadSchema = z.templateLiteral([
	z.enum([
		"serakki-mini",
		"serakki",
	]),
	"-",
	z.enum([
		"x64.exe",
		"arm64.dmg",
		"x64.AppImage",
	]),
]);

export type DesktopDownloadSchema = typeof DesktopDownloadSchema;
export namespace DesktopDownloadSchema {
	export type Type = z.infer<DesktopDownloadSchema>;
}
