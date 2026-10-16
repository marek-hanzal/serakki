import { ArrowUpRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";

/** Browser play is its own offer, separate from the native Mini downloads. */
export function OnlineInvitation({ fullGameHref }: { readonly fullGameHref: string }) {
	return (
		<section
			className="home-online"
			id="online"
			data-ui="OnlineInvitation"
		>
			<div className="home-online-introduction">
				<div>
					<h2>
						Your games.
						<br />
						<em>One account.</em>
					</h2>
					<p>
						Create your account, choose your game, and play in your browser. No
						installation needed.
					</p>
				</div>
				<ArtworkImage
					className="home-online-world"
					src={readWebsiteImageSourceFn("world-workshop-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt="A portal opening into a world ready to explore."
				/>
			</div>
			<div className="home-online-games">
				<article>
					<h3>Serakki Mini</h3>
					<p>
						Free to claim. Yours to explore. Add Mini to your account and start with its
						own world of combinations and discoveries.
					</p>
					<Link
						className="home-online-claim"
						to="/my/claim/$license"
						params={{
							license: "serakki-mini",
						}}
					>
						Claim Mini
						<ArrowUpRight />
					</Link>
				</article>
				<article>
					<h3>Serakki</h3>
					<p>
						The full game takes you further. It requires a paid licence and is still in
						development.
					</p>
					<a
						className="home-online-explore"
						href={fullGameHref}
					>
						Discover the full game <ArrowUpRight className="site-link-arrow" />
					</a>
				</article>
			</div>
			<div className="home-online-account">
				<Link to="/register">
					Create your free account <ArrowUpRight className="site-link-arrow" />
				</Link>
				<Link to="/login">
					Already have an account? Sign in <ArrowUpRight className="site-link-arrow" />
				</Link>
			</div>
		</section>
	);
}
