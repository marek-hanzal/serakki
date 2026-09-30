export function Hero() {
	return (
		<section
			data-ui="Hero"
			className="hero wrap"
		>
			<div className="hero-copy">
				<h1>
					What happens
					<br />
					if I try <em>this?</em>
				</h1>
				<p>
					Settle into a cozy little room and build a world at your own pace. Try curious
					combinations, discover new recipes, and see where a slightly ridiculous idea
					takes you.
				</p>
				<p>
					Play the world I’m making, or create your own. The Editor is part of Serakki, so
					anyone can make new games and share them with other players.
				</p>
				<div className="hero-actions">
					<a
						className="button"
						href="/download/"
					>
						Download &amp; play <span>↓</span>
					</a>
					<a
						className="text-link"
						href="/game/#gameplay"
					>
						Watch a gameplay sample ↗
					</a>
				</div>
				<p className="platforms">An offline game for Mac, Windows &amp; Linux.</p>
			</div>
			<img
				className="hero-art"
				src="/media/hero.webp"
				width="1518"
				height="993"
				alt="Serakki, with pink-maned unicorns, golden machinery, and a slightly excessive amount of magic."
			/>
		</section>
	);
}
