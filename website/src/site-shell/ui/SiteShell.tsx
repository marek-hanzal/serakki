import "../style/home-footer.css";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { useAmbientArtworkMotion } from "../../artwork/ui/useAmbientArtworkMotion";
import type { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { About } from "../../about/ui/About";

export function SiteShell({ children }: { readonly children: ReactNode }) {
	const ambientRef = useAmbientArtworkMotion(".maker-atmosphere");
	const home = useRouterState({
		select: (state) => state.location.pathname === "/",
	});
	return (
		<>
			<header
				data-ui="SiteHeader"
				className="masthead wrap"
			>
				<a
					className="wordmark"
					href="/"
				>
					Serakki<span>✦</span>
				</a>
				<nav>
					<a
						className="nav-download nav-download-desktop"
						href={home ? "#download" : "/download/"}
					>
						Download ↓
					</a>
					<a
						className="nav-download nav-download-mobile"
						href="/download/"
					>
						Serakki Mini
					</a>
					<a href="/game/">The game</a>
					<a href="/editor/">The Editor</a>
					<a href="/agents/">For your agent</a>
				</nav>
			</header>
			<div className="release-strip">
				<p className="wrap">
					<strong>Serakki Mini is available</strong>
					<span>A compact Serakki experience. Community games, free to play.</span>
				</p>
			</div>
			<main>{children}</main>
			<div
				ref={ambientRef}
				className="site-footer-region"
			>
				{home && (
					<>
						<div className="maker-atmosphere">
							<ArtworkImage
								className="maker-lantern"
								src="/media/world/lantern.webp"
								width="1254"
								height="1254"
								loading="lazy"
								alt=""
							/>
							<ArtworkImage
								className="maker-tree"
								src="/media/world/tree.webp"
								width="1254"
								height="1254"
								loading="lazy"
								alt=""
							/>
						</div>
						<About />
					</>
				)}
				<footer
					data-ui="SiteFooter"
					className="wrap"
				>
					<a
						className="wordmark"
						href="/"
					>
						Serakki<span>✦</span>
					</a>
					<a href="https://www.youtube.com/@Serakki-Game">YouTube ↗</a>
					<a href="https://discord.gg/XtjRQgbdrK">Discord ↗</a>
					<a href="mailto:support@serakki.dev">support@serakki.dev</a>
					<p>Made by Marek Hanzal.</p>
				</footer>
			</div>
		</>
	);
}
