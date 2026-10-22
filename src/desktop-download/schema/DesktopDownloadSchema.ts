import { z } from "zod";

/** Only the published installer matrix can select a CDN object or an edition grant. */
export const DesktopDownloadSchema = z.templateLiteral([
	z.enum([
		"serakki-mini",
		"serakki",
	]),
	"-",
	z.enum([
		"windows-x64.exe",
		"macos-arm64.dmg",
		"linux-x64.AppImage",
	]),
]);

export type DesktopDownloadSchema = typeof DesktopDownloadSchema;
export namespace DesktopDownloadSchema {
	export type Type = z.infer<DesktopDownloadSchema>;
}
