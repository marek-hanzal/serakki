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
		"windows-x64.zip",
		"macos-arm64.dmg",
		"macos-arm64.zip",
		"linux-x64.AppImage",
		"linux-arm64.AppImage",
	]),
]);

export type DesktopDownloadSchema = typeof DesktopDownloadSchema;
export namespace DesktopDownloadSchema {
	export type Type = z.infer<DesktopDownloadSchema>;
}
