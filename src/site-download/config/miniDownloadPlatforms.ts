/** Release publication keeps these fixed installer paths in the selected Public zone. */
export const createMiniDownloadPlatformsFn = (origin = "https://public.serakki.dev") => {
	const latestDownload = `${origin.replace(/\/+$/, "")}/download`;
	return [
		{
			id: "windows",
			name: "Windows",
			glyph: "⊞",
			href: `${latestDownload}/serakki-mini-windows-x64.exe`,
			format: "EXE installer",
			alternativeHref: `${latestDownload}/serakki-mini-windows-x64.zip`,
			alternativeLabel: "Get the ZIP instead",
		},
		{
			id: "mac",
			name: "Mac",
			glyph: "⌘",
			href: `${latestDownload}/serakki-mini-macos-arm64.dmg`,
			format: "DMG · Apple Silicon",
			alternativeHref: `${latestDownload}/serakki-mini-macos-arm64.zip`,
			alternativeLabel: "Get the ZIP instead",
		},
		{
			id: "linux",
			name: "Linux",
			href: `${latestDownload}/serakki-mini-linux-x64.AppImage`,
			format: "AppImage",
			alternativeHref: `${latestDownload}/serakki-mini-linux-arm64.AppImage`,
			alternativeLabel: "On ARM64? Get that build",
		},
	] as const;
};

export const miniDownloadPlatforms = createMiniDownloadPlatformsFn(
	import.meta.env?.VITE_SERAKKI_PUBLIC_ORIGIN,
);
