import { ArrowUpRight } from "lucide-react";
import { SiteHeader } from "./SiteHeader";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import "~/site-shell/style/home-footer.css";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { About } from "~/site-about/ui/About";
import { siteIdentity } from "~/site-head/config/siteIdentity";

/** The mounted composition owns its layout; a pending destination must not restyle it. */
export function SiteShell({
	children,
	home = false,
}: {
	readonly children: ReactNode;
	readonly home?: boolean;
}) {
	return (
		<>
			<SiteHeader />
			<main
				{...readDataUiFn({
					dataUi: "SiteMain",
					state: {
						document: !home,
					},
				})}
			>
				{children}
			</main>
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
					<Link
						className="wordmark"
						to="/"
					>
						Serakki<span>✦</span>
					</Link>
					<Link to="/register">Create an account</Link>
					<Link to="/login">Sign in</Link>
					<Link to="/legal/license">License</Link>
					<Link to="/legal/terms">Terms of Service</Link>
					<Link to="/legal/privacy">Privacy Policy</Link>
					<a href={siteIdentity.youtube}>
						YouTube <ArrowUpRight className="site-link-arrow" />
					</a>
					<a href={siteIdentity.discord}>
						Discord <ArrowUpRight className="site-link-arrow" />
					</a>
					<a href={siteIdentity.contact}>support@serakki.dev</a>
					<div className="footer-maker">
						<p>Made by {siteIdentity.author}.</p>
						<a
							className="footer-origin"
							href={siteIdentity.madeIn.href}
						>
							<span>✦</span> {siteIdentity.madeIn.label}{" "}
							<ArrowUpRight className="site-link-arrow" />
						</a>
					</div>
				</footer>
			</div>
		</>
	);
}
