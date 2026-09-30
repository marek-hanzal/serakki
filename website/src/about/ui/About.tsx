export function About() {
	return (
		<>
			<section
				data-ui="About"
				className="author wrap section"
				id="about"
			>
				<img
					src="/media/marek.jpeg"
					width="1200"
					height="1600"
					loading="lazy"
					alt="Marek Hanzal, creator of Serakki."
				/>
				<div>
					<h2>Hi, I’m Marek.</h2>
					<p>
						I love wild ideas and carefully thought-out details. I want the things I
						make to feel good to use, with care in the little things you might never
						consciously notice.
					</p>
					<p>
						Making a game has been a dream of mine for a long time. Serakki is how I’m
						finally giving it a go, with modern tools letting me do far more than I
						could on my own before.
					</p>
					<p>
						I’m taking my time to make something I’m proud of. I hope you’ll enjoy
						spending a little time in it.
					</p>
				</div>
			</section>
			<section
				className="credits wrap"
				id="credits"
			>
				<h2>Made with a little help.</h2>
				<p>
					Serakki is created by Marek Hanzal. Authorship and direction of the
					architecture, code, and product are mine. These are the tools and resources
					helping me bring it to life.
				</p>
				<dl>
					<div>
						<dt>Game assets</dt>
						<dd>GPT Images 2.5</dd>
					</div>
					<div>
						<dt>Music</dt>
						<dd>Suno</dd>
					</div>
					<div>
						<dt>Development assistance</dt>
						<dd>GPT 5.4–5.6 &amp; Astra</dd>
					</div>
					<div>
						<dt>Some sound effects</dt>
						<dd>
							<a href="https://mixkit.co/">Mixkit ↗</a> &amp;{" "}
							<a href="https://kenney.nl/">Kenney ↗</a>
						</dd>
					</div>
				</dl>
			</section>
		</>
	);
}
