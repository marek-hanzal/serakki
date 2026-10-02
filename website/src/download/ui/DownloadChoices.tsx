import "../style/download-choices.css";
import { useEffect, useState } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

// Release publishes these unversioned names; GitHub resolves the current Mini release.
const latestRelease = "https://github.com/marek-hanzal/serakki-game/releases/latest";
const platforms = [
	{
		id: "mac",
		name: "Mac",
		glyph: "⌘",
		hardware: "macOS · Apple Silicon",
		file: "serakki-mini-macos-arm64.dmg",
		format: "DMG installer",
		alternative: "serakki-mini-macos-arm64.zip",
		alternativeLabel: "Get the ZIP instead ↗",
	},
	{
		id: "windows",
		name: "Windows",
		glyph: "⊞",
		hardware: "Windows · Intel / AMD 64-bit",
		file: "serakki-mini-windows-x64.exe",
		format: "EXE installer",
		alternative: "serakki-mini-windows-x64.zip",
		alternativeLabel: "Get the ZIP instead ↗",
	},
	{
		id: "linux",
		name: "Linux",
		glyph: "›_",
		hardware: "Linux · Intel / AMD 64-bit",
		file: "serakki-mini-linux-x64.AppImage",
		format: "AppImage",
		alternative: "serakki-mini-linux-arm64.AppImage",
		alternativeLabel: "On ARM64? Get that build ↗",
	},
] as const;

type PlatformId = (typeof platforms)[number]["id"];

// This is a visual recommendation, never an admission check or an automatic download.
function readPreferredPlatformFn(userAgent: string, maxTouchPoints: number): PlatformId | null {
	if (
		/Android|iPhone|iPad|iPod|CrOS|Windows Phone/i.test(userAgent) ||
		(/Macintosh/i.test(userAgent) && maxTouchPoints > 1)
	) {
		return null;
	}
	if (/Windows NT/i.test(userAgent)) return "windows";
	if (/Macintosh|Mac OS X/i.test(userAgent)) return "mac";
	if (/Linux/i.test(userAgent)) return "linux";
	return null;
}

/** Native installer links stay usable before hydration and without a release API request. */
export function DownloadChoices() {
	const [preferred, setPreferred] = useState<PlatformId | null>(null);
	useEffect(() => {
		setPreferred(readPreferredPlatformFn(navigator.userAgent, navigator.maxTouchPoints));
	}, []);
	const others = platforms.filter((platform) => platform.id !== preferred);
	const choices = preferred
		? [
				...others.slice(0, 1),
				...platforms.filter((platform) => platform.id === preferred),
				...others.slice(1),
			]
		: platforms;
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
				className="download-platforms"
				id="download"
				{...readDataUiFn({
					dataUi: "DownloadPlatforms",
					state: {
						preferred: preferred ?? undefined,
					},
				})}
			>
				{choices.map((platform) => (
					<article
						key={platform.id}
						className="download-platform"
						{...readDataUiFn({
							dataUi: "DownloadPlatform",
							state: {
								platform: platform.id,
								recommended: preferred === platform.id,
							},
						})}
					>
						<div className="download-platform-heading">
							<span className="download-platform-glyph">{platform.glyph}</span>
							<div>
								<h3>{platform.name}</h3>
								<p>{platform.hardware}</p>
							</div>
						</div>
						<a
							className="download-action"
							href={`${latestRelease}/download/${platform.file}`}
						>
							Download for {platform.name}
							<span>↓</span>
						</a>
						<div className="download-platform-details">
							<span>{platform.format}</span>
							<a href={`${latestRelease}/download/${platform.alternative}`}>
								{platform.alternativeLabel}
							</a>
						</div>
					</article>
				))}
			</div>
		</div>
	);
}
