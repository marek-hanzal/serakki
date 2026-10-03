import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import "../style/home-footer.css";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import type { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { About } from "../../about/ui/About";

export function SiteShell({ children }: { readonly children: ReactNode }) {
	const home = useRouterState({
		select: (state) => state.location.pathname === "/",
	});
	return (
		<>
			{!home && (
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
					<a href="/">Back to the world ↗</a>
				</header>
			)}
			<main>{children}</main>
			<div className="site-footer-region">
				{home && (
					<>
						<div className="maker-atmosphere">
							<ArtworkImage
								className="maker-lantern"
								src={readWebsiteImageSourceFn("world-lantern")}
								width="1254"
								height="1254"
								loading="lazy"
								alt=""
							/>
							<ArtworkImage
								className="maker-tree"
								src={readWebsiteImageSourceFn("world-tree")}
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
					<a href="/license/">License</a>
					<a href="/privacy/">Privacy Policy</a>
					<a href="https://www.youtube.com/@Serakki-Game">YouTube ↗</a>
					<a href="https://discord.gg/XtjRQgbdrK">Discord ↗</a>
					<a href="mailto:support@serakki.dev">support@serakki.dev</a>
					<p>Made by Marek Hanzal.</p>
				</footer>
			</div>
		</>
	);
}
