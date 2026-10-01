import { HeroInvitation } from "./HeroInvitation";
import { HeroWorld } from "./HeroWorld";

export function DesktopHero() {
	return (
		<section
			data-ui="DesktopHero"
			className="home-hero"
		>
			<div className="hero-atmosphere" />
			<HeroWorld />
			<div className="hero-invitation">
				<HeroInvitation>
					<a
						className="button"
						href="#download"
					>
						Try Serakki Mini <span>↓</span>
					</a>
				</HeroInvitation>
			</div>
		</section>
	);
}
