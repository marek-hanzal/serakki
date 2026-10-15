import { Monitor } from "lucide-react";

/** Unsupported devices get an independent public document instead of a scaled dashboard. */
export const MobileMy = () => (
	<main
		className="my-mobile"
		data-ui="MobileMy"
	>
		<a
			className="my-mobile-brand"
			href="https://serakki.dev/"
		>
			Serakki<span>✦</span>
		</a>
		<div className="my-mobile-message">
			<div className="my-page-symbol">
				<Monitor className="size-8" />
			</div>
			<h1>Please use a computer</h1>
			<p>
				Serakki My is designed for a desktop or laptop. Open this page on a computer to
				manage your profile and games.
			</p>
			<a href="https://serakki.dev/">Back to Serakki ↗</a>
		</div>
	</main>
);
