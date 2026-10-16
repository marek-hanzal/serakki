import { LinuxGlyph } from "~/site-download/ui/LinuxGlyph";
import { ArrowUpRight, Download } from "lucide-react";
import "~/site-download/style/download-choices.css";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { miniDownloadPlatforms } from "~/site-download/config/miniDownloadPlatforms";
import { DownloadLicenseNotice } from "~/site-download/ui/DownloadLicenseNotice";

/** Native installer links stay usable before hydration and without a release API request. */
export function DownloadChoices() {
	return (
		<div
			data-ui="DownloadChoices"
			className="download-choices"
		>
			<div
				data-ui="DownloadPlatforms"
				className="download-platforms"
			>
				{miniDownloadPlatforms.map((platform) => (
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
							href={platform.href}
						>
							<div className="download-platform-heading">
								<span className="download-platform-glyph">
									{platform.id === "linux" ? <LinuxGlyph /> : platform.glyph}
								</span>
								<h3>{platform.name}</h3>
							</div>
							<span className="download-platform-arrow">
								<Download />
							</span>
							<span className="download-platform-format">
								Download {platform.format}
							</span>
						</a>
						<a
							className="download-platform-alternative"
							href={platform.alternativeHref}
						>
							{platform.alternativeLabel}
							<ArrowUpRight className="site-link-arrow" />
						</a>
					</article>
				))}
			</div>
			<DownloadLicenseNotice />
		</div>
	);
}
