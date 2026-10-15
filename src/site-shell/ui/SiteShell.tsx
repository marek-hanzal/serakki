import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import "~/site-shell/style/home-footer.css";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import type { ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { About } from "~/site-about/ui/About";
import { siteIdentity } from "~/site-head/config/siteIdentity";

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
					<a href="/legal/license/">License</a>
					<a href="/legal/terms/">Terms of Service</a>
					<a href="/legal/privacy/">Privacy Policy</a>
					<a href={siteIdentity.youtube}>YouTube ↗</a>
					<a href={siteIdentity.discord}>Discord ↗</a>
					<a href={siteIdentity.contact}>support@serakki.dev</a>
					<div className="footer-maker">
						<p>Made by {siteIdentity.author}.</p>
						<a
							className="footer-origin"
							href={siteIdentity.madeIn.href}
						>
							<span>✦</span> {siteIdentity.madeIn.label} ↗
						</a>
					</div>
				</footer>
			</div>
		</>
	);
}
