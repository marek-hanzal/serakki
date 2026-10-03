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
				A cozy offline game for curious minds. Combine things. See what happens.
			</p>
			<div className="hero-actions">{children}</div>
		</>
	);
}
