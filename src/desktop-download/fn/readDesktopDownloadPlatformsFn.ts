/** Both desktop editions use the same published platform matrix and fixed filenames. */
export const readDesktopDownloadPlatformsFn = (edition: "mini" | "serakki") => {
	const prefix = edition === "mini" ? "serakki-mini" : "serakki";
	return [
		{
			id: "windows",
			name: "Windows",
			glyph: "⊞",
			file: `${prefix}-windows-x64.exe`,
			format: "EXE installer",
			alternativeFile: `${prefix}-windows-x64.zip`,
			alternativeLabel: "Get the ZIP instead",
		},
		{
			id: "mac",
			name: "Mac",
			glyph: "⌘",
			file: `${prefix}-macos-arm64.dmg`,
			format: "DMG · Apple Silicon",
			alternativeFile: `${prefix}-macos-arm64.zip`,
			alternativeLabel: "Get the ZIP instead",
		},
		{
			id: "linux",
			name: "Linux",
			file: `${prefix}-linux-x64.AppImage`,
			format: "AppImage",
			alternativeFile: `${prefix}-linux-arm64.AppImage`,
			alternativeLabel: "On ARM64? Get that build",
		},
	] as const;
};
