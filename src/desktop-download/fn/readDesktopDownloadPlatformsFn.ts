/** Both desktop editions use the same published platform matrix and fixed filenames. */
export const readDesktopDownloadPlatformsFn = (edition: "mini" | "serakki") => {
	const prefix = edition === "mini" ? "serakki-mini" : "serakki";
	return [
		{
			id: "windows",
			name: "Windows · x64",
			file: `${prefix}-x64.exe`,
			format: "EXE installer",
		},
		{
			id: "mac",
			name: "Mac · Apple Silicon",
			file: `${prefix}-arm64.dmg`,
			format: "DMG disk image",
		},
		{
			id: "linux",
			name: "Linux · x64",
			file: `${prefix}-x64.AppImage`,
			format: "AppImage",
		},
	] as const;
};
