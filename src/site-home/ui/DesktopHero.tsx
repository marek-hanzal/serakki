import { homeProductFacts } from "~/site-home/config/homeProductFacts";
import { HeroInvitation } from "~/site-home/ui/HeroInvitation";
import { HeroWorld } from "~/site-home/ui/HeroWorld";
import { DownloadChoices } from "~/site-download/ui/DownloadChoices";
import { DownloadWorld } from "~/site-download/ui/DownloadWorld";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";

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
					<h1 className="hero-heading">
						<a
							className="wordmark hero-brand"
							href="/"
						>
							Serakki<span data-nosnippet="">✦</span>
						</a>
						<span className="hero-play-actions">
							{homeProductFacts.playActions.map((action) => (
								<span key={action}>{action}</span>
							))}
						</span>
					</h1>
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
				<p className="hero-mini-boundary">{homeProductFacts.miniBoundary}</p>
			</div>
			<div className="hero-bridge">
				<DownloadWorld />
				<h2 className="curiosity-bridge">
					<em>
						<span data-nosnippet="">…why?</span>
					</em>
				</h2>
			</div>
		</section>
	);
}
