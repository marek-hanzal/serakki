export function Hero() {
	return (
		<section
			data-ui="Hero"
			className="home-hero"
		>
			<div className="hero-atmosphere" />
			<img
				className="hero-tree"
				src="/media/world/tree.png"
				width="1254"
				height="1254"
				alt=""
			/>
			<img
				className="hero-portal"
				src="/media/world/forest-portal.png"
				width="1254"
				height="1254"
				alt="A stone portal opening onto a bright, unfamiliar forest."
			/>
			<div className="hero-invitation">
				<h1>
					What if
					<br />
					you tried <em>this?</em>
				</h1>
				<p className="hero-description">
					A cozy offline game about following your curiosity. Put things together. See
					what happens. Make a little world of your own.
				</p>
				<a
					className="button"
					href="/download/"
				>
					Step into Serakki <span>↗</span>
				</a>
				<p className="hero-availability">
					Free during the playtest · Mac, Windows &amp; Linux
				</p>
			</div>
			<img
				className="hero-camp"
				src="/media/world/lit-base-camp.png"
				width="1254"
				height="1254"
				alt="A tiny welcoming camp, lit up for the evening."
			/>
			<img
				className="hero-cow"
				src="/media/world/amethyst-cow.png"
				width="1254"
				height="1254"
				alt="A rather improbable purple crystal cow."
			/>
		</section>
	);
}
