import "../style/download-page.css";
import { DownloadChoices } from "./DownloadChoices";
import { DownloadWorld } from "./DownloadWorld";

export function Downloads() {
	return (
		<section
			data-ui="Downloads"
			className="download-page"
			id="mini"
		>
			<div className="download-page-content">
				<div className="download-page-intro">
					<div>
						<h1>
							Serakki Mini
							<br />
							<em>is available.</em>
						</h1>
						<p>
							Your free standalone player for Serakki worlds. Start with a compact
							Serakki experience based on the full game, then open games made by the
							community and play them for free. Mini receives care alongside the full
							game; the original Serakki Experience and the Editor come with the full
							game.
						</p>
						<a
							className="text-link"
							href="/game/#editions"
						>
							Discover Mini and the full game ↗
						</a>
					</div>
					<DownloadWorld />
				</div>
				<DownloadChoices />
				<p className="download-mobile-note">
					Available for desktop: Mac, Windows &amp; Linux.
				</p>
			</div>
		</section>
	);
}
