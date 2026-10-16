import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ArrowDown } from "lucide-react";
import { miniDownloadPlatforms } from "~/site-download/config/miniDownloadPlatforms";
import { DownloadLicenseNotice } from "~/site-download/ui/DownloadLicenseNotice";
import "~/site-download/style/primary-download.css";

/** The document's pre-paint platform hint selects native links without hydration. */
export function PrimaryDownload() {
	return (
		<div data-ui="PrimaryDownload">
			{miniDownloadPlatforms.map((platform) => (
				<div
					key={platform.id}
					className="primary-download-platform"
					{...readDataUiFn({
						dataUi: "PrimaryDownloadPlatform",
						state: {
							platform: platform.id,
						},
					})}
				>
					<a
						className="primary-download-action"
						href={platform.href}
					>
						<span className="primary-download-label">
							Download Serakki Mini
							<small>
								for {platform.name}
								{platform.id === "mac" && " · Apple Silicon"}
							</small>
						</span>
						<ArrowDown className="primary-download-arrow" />
					</a>
					<div className="primary-download-alternatives">
						{miniDownloadPlatforms
							.filter((other) => other.id !== platform.id)
							.map((other) => (
								<a
									key={other.id}
									className="primary-download-alternative"
									href={other.href}
								>
									for {other.name}
									{other.id === "mac" && " · Apple Silicon"}
								</a>
							))}
					</div>
				</div>
			))}
			<DownloadLicenseNotice />
		</div>
	);
}
