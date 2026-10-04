import "../style/download-choices.css";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { miniDownloadPlatforms } from "../config/miniDownloadPlatforms";
import { DownloadLicenseNotice } from "./DownloadLicenseNotice";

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
									{platform.id === "linux" ? (
										<svg viewBox="0 0 24 24">
											<use href="/media/icons/linux.svg#linux" />
										</svg>
									) : (
										platform.glyph
									)}
								</span>
								<h3>{platform.name}</h3>
							</div>
							<span className="download-platform-arrow">
								<svg
									viewBox="0 0 24 24"
									fill="none"
								>
									<path d="M12 3V15M7 10L12 15L17 10M4 17V21H20V17" />
								</svg>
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
						</a>
					</article>
				))}
			</div>
			<DownloadLicenseNotice />
		</div>
	);
}
