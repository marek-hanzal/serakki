// Release publishes these unversioned names; GitHub resolves the current Mini release.
const latestDownload = "https://github.com/marek-hanzal/serakki-game/releases/latest/download";

export const miniDownloadPlatforms = [
	{
		id: "windows",
		name: "Windows",
		glyph: "⊞",
		href: `${latestDownload}/serakki-mini-windows-x64.exe`,
		format: "EXE installer",
		alternativeHref: `${latestDownload}/serakki-mini-windows-x64.zip`,
		alternativeLabel: "Get the ZIP instead ↗",
	},
	{
		id: "mac",
		name: "Mac",
		glyph: "⌘",
		href: `${latestDownload}/serakki-mini-macos-arm64.dmg`,
		format: "DMG · Apple Silicon",
		alternativeHref: `${latestDownload}/serakki-mini-macos-arm64.zip`,
		alternativeLabel: "Get the ZIP instead ↗",
	},
	{
		id: "linux",
		name: "Linux",
		href: `${latestDownload}/serakki-mini-linux-x64.AppImage`,
		format: "AppImage",
		alternativeHref: `${latestDownload}/serakki-mini-linux-arm64.AppImage`,
		alternativeLabel: "On ARM64? Get that build ↗",
	},
] as const;
