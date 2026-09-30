export function Downloads({ heading: Heading = "h2" }: { readonly heading?: "h1" | "h2" }) {
	return (
		<section
			data-ui="Downloads"
			className="downloads wrap"
			id="download"
		>
			<Heading>Make yourself at home.</Heading>
			<p>
				Download Serakki for free while we get ready for Steam Early Access. The game and
				Editor are both included. This is an early playtest, so expect a few rough edges.
			</p>
			<p className="platforms">
				Mac · Apple Silicon / Windows · x64 / Linux · x64 &amp; ARM64
			</p>
			<a
				className="button"
				href="https://github.com/marek-hanzal/serakki/releases/latest"
			>
				Choose your download <span>↗</span>
			</a>
			<a
				className="text-link release-notes"
				href="https://github.com/marek-hanzal/serakki/releases/latest"
			>
				All downloads &amp; release notes ↗
			</a>
		</section>
	);
}
