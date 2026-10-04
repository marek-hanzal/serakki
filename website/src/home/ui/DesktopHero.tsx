import { HeroInvitation } from "./HeroInvitation";
import { HeroWorld } from "./HeroWorld";
import { DownloadChoices } from "../../download/ui/DownloadChoices";
import { DownloadWorld } from "../../download/ui/DownloadWorld";
import { desktopProductFacts } from "../config/desktopProductFacts";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";

export function DesktopHero() {
	return (
		<section
			data-ui="DesktopHero"
			className="home-hero"
		>
			<div className="hero-stage">
				<div className="hero-atmosphere" />
				<HeroWorld />
				<div className="hero-invitation">
					<a
						className="wordmark hero-brand"
						href="/"
					>
						Serakki<span>✦</span>
					</a>
					<p className="hero-play-actions">
						{desktopProductFacts.playActions.map((action) => (
							<span key={action}>{action}</span>
						))}
					</p>
					<HeroInvitation />
				</div>
			</div>
			<div
				className="hero-downloads"
				id="mini"
				data-ui="HeroDownloads"
			>
				<div className="hero-download-atmosphere">
					<ArtworkImage
						className="hero-download-art"
						src={readWebsiteImageSourceFn("world-packed-tent")}
						width="640"
						height="640"
						loading="lazy"
						alt=""
					/>
				</div>
				<div
					className="hero-download-heading"
					id="download"
				>
					<h2>
						Download <em>Serakki Mini</em>
					</h2>
					<span className="hero-download-note">
						<span>✦</span> Free to play
					</span>
				</div>
				<DownloadChoices />
				<p className="hero-mini-boundary">{desktopProductFacts.miniBoundary}</p>
			</div>
			<div className="hero-bridge">
				<DownloadWorld />
				<h2 className="curiosity-bridge">
					<em>…why?</em>
				</h2>
			</div>
		</section>
	);
}
