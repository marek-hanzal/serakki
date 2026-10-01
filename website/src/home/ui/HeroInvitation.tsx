import type { ReactNode } from "react";

export function HeroInvitation({ children }: { readonly children: ReactNode }) {
	return (
		<>
			<h1>
				What if
				<br />
				you tried <em>this?</em>
			</h1>
			<p className="hero-description">
				A cozy offline game about following your curiosity. Put things together. See what
				happens. Build a world of your own.
			</p>
			{children}
			<p className="hero-availability">Serakki Mini · A free player for desktop</p>
		</>
	);
}
