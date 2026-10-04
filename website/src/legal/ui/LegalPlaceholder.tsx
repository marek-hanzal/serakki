import { legalPlaceholder } from "../config/legalPlaceholder";
import { siteIdentity } from "../../site-head/config/siteIdentity";

export function LegalPlaceholder({ title }: { readonly title: "License" | "Privacy Policy" }) {
	return (
		<div className="paper">
			<section
				data-ui="LegalPlaceholder"
				className="wrap section"
			>
				<h1>{title}</h1>
				<p className="mt-8">{legalPlaceholder.notice}</p>
				<p>
					Questions? <a href={siteIdentity.contact}>support@serakki.dev</a>
				</p>
				<a
					className="button"
					href="/"
				>
					Back to Serakki ↗
				</a>
			</section>
		</div>
	);
}
