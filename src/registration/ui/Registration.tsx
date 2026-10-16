import { SiteHeader } from "~/site-shell/ui/SiteHeader";
import { Link } from "@tanstack/react-router";
import { companion, kit, lantern, portal } from "virtual:registration-artwork";
import type { ReactNode } from "react";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";

/** This public document uses finite registration requests without mounting the launcher or product runtime. */
export function Registration({ form }: { readonly form: ReactNode }) {
	return (
		<div data-ui="Registration">
			<SiteHeader />
			<main>
				<section
					className="registration-layout"
					data-ui="RegistrationLayout"
				>
					<div className="registration-world">
						<h1>
							Your next
							<br />
							<em>what if?</em>
						</h1>
						<div className="registration-scene">
							<ArtworkImage
								className="registration-portal"
								src={portal}
								width="1254"
								height="1254"
								decoding="async"
								alt=""
							/>
							<ArtworkImage
								className="registration-kit"
								src={kit}
								width="1254"
								height="1254"
								decoding="async"
								alt=""
							/>
							<ArtworkImage
								className="registration-companion"
								src={companion}
								width="1254"
								height="1254"
								decoding="async"
								alt=""
							/>
							<span className="registration-spark registration-spark-one">✦</span>
							<span className="registration-spark registration-spark-two">✧</span>
						</div>
						<p className="registration-world-note">
							A curious world. Unexpected discoveries.
							<br />
							And a place to make yourself at home.
						</p>
					</div>
					<div className="registration-panel">
						<ArtworkImage
							className="registration-lantern"
							src={lantern}
							width="1254"
							height="1254"
							decoding="async"
							alt=""
						/>
						{form}
					</div>
				</section>
			</main>
			<footer className="registration-footer">
				<p>A world of possibilities. Your place in Serakki.</p>
				<nav>
					<Link to="/legal/terms">Terms of Service</Link>
					<Link to="/legal/license">License</Link>
					<Link to="/legal/privacy">Privacy Policy</Link>
				</nav>
				<span>Made by Marek Hanzal.</span>
			</footer>
		</div>
	);
}
