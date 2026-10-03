import type { ReactNode } from "react";

export function HeroInvitation({ children }: { readonly children: ReactNode }) {
	return (
		<>
			<h1 className="hero-question">
				What…
				<br />
				<em>…if?</em>
			</h1>
			<p className="hero-description">
				A cozy offline game with a curious streak. Combine things. Follow the consequences.
				Build a world that feels like yours.
			</p>
			{children}
			<p className="hero-availability">
				Serakki Mini is available · Free for Mac, Windows &amp; Linux
			</p>
		</>
	);
}
