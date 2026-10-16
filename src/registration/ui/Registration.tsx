import { Link } from "@tanstack/react-router";
import { companion, kit, lantern, portal } from "virtual:registration-artwork";
import { RegistrationForm } from "./RegistrationForm";
import type { ReactNode } from "react";

/** This public document uses finite registration requests without mounting the launcher or product runtime. */
export function Registration({ form }: { readonly form?: ReactNode }) {
	return (
		<div data-ui="Registration">
			<header className="registration-header">
				<Link
					className="registration-brand"
					to="/"
				>
					Serakki<span>✦</span>
				</Link>
				<Link
					className="registration-back"
					to="/"
				>
					Back to the world ↗
				</Link>
			</header>
			<main>
				<section
					className="registration-layout"
					data-ui="RegistrationLayout"
				>
					<div className="registration-world">
						<p className="registration-eyebrow">
							<span className="registration-desktop-copy">
								A LITTLE CURIOSITY GOES A LONG WAY
							</span>
							<span className="registration-mobile-copy">
								A WORLD OF POSSIBILITIES
							</span>
						</p>
						<h1>
							Your next
							<br />
							<em>what if?</em>
						</h1>
						<div className="registration-scene">
							<img
								className="registration-portal"
								src={portal}
								width="1254"
								height="1254"
								decoding="async"
								alt=""
							/>
							<img
								className="registration-kit"
								src={kit}
								width="1254"
								height="1254"
								decoding="async"
								alt=""
							/>
							<img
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
						<img
							className="registration-lantern"
							src={lantern}
							width="1254"
							height="1254"
							decoding="async"
							alt=""
						/>
						{form ?? <RegistrationForm />}
					</div>
				</section>
			</main>
			<footer className="registration-footer">
				<p>A world of possibilities. A little place for you.</p>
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
