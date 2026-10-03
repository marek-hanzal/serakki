import "../style/download-choices.css";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

// Release publishes these unversioned names; GitHub resolves the current Mini release.
const latestRelease = "https://github.com/marek-hanzal/serakki-game/releases/latest";
const platforms = [
	{
		id: "windows",
		name: "Windows",
		glyph: "⊞",
		file: "serakki-mini-windows-x64.exe",
		format: "EXE installer",
		alternative: "serakki-mini-windows-x64.zip",
		alternativeLabel: "Get the ZIP instead ↗",
	},
	{
		id: "mac",
		name: "Mac",
		glyph: "⌘",
		file: "serakki-mini-macos-arm64.dmg",
		format: "DMG installer",
		alternative: "serakki-mini-macos-arm64.zip",
		alternativeLabel: "Get the ZIP instead ↗",
	},
	{
		id: "linux",
		name: "Linux",
		glyph: "›_",
		file: "serakki-mini-linux-x64.AppImage",
		format: "AppImage",
		alternative: "serakki-mini-linux-arm64.AppImage",
		alternativeLabel: "On ARM64? Get that build ↗",
	},
] as const;

/** Native installer links stay usable before hydration and without a release API request. */
export function DownloadChoices() {
	return (
		<div
			data-ui="DownloadChoices"
			className="download-choices"
		>
			<ul className="download-perks">
				<li>A compact sandbox</li>
				<li>Play offline</li>
				<li>Room to experiment</li>
			</ul>
			<div
				data-ui="DownloadPlatforms"
				className="download-platforms"
			>
				{platforms.map((platform) => (
					<article
						key={platform.id}
						className="download-platform"
						{...readDataUiFn({
							dataUi: "DownloadPlatform",
							state: {
								platform: platform.id,
							},
						})}
					>
						<a
							className="download-action"
							href={`${latestRelease}/download/${platform.file}`}
						>
							<div className="download-platform-heading">
								<span className="download-platform-glyph">{platform.glyph}</span>
								<h3>{platform.name}</h3>
							</div>
							<span className="download-platform-arrow">↓</span>
							<span className="download-platform-format">{platform.format}</span>
						</a>
						<a
							className="download-platform-alternative"
							href={`${latestRelease}/download/${platform.alternative}`}
						>
							{platform.alternativeLabel}
						</a>
					</article>
				))}
			</div>
		</div>
	);
}
