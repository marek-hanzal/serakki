export function LegalPlaceholder({ title }: { readonly title: "License" | "Privacy Policy" }) {
	return (
		<div className="paper">
			<section
				data-ui="LegalPlaceholder"
				className="wrap section"
			>
				<h1>{title}</h1>
				<p className="mt-8">This page is being prepared.</p>
				<p>
					Questions? <a href="mailto:support@serakki.dev">support@serakki.dev</a>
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
