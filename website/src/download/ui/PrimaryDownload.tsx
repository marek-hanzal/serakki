import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { miniDownloadPlatforms } from "../config/miniDownloadPlatforms";
import "../style/primary-download.css";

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
							<small>for {platform.name}</small>
						</span>
						<span className="primary-download-arrow">↓</span>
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
								</a>
							))}
					</div>
				</div>
			))}
		</div>
	);
}
