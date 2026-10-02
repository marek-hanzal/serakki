import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
export function About() {
	return (
		<div
			data-ui="About"
			className="home-maker"
		>
			<div
				className="maker-letter flex items-center gap-9"
				id="about"
			>
				<img
					src={readWebsiteImageSourceFn("marek")}
					width="480"
					height="640"
					loading="lazy"
					alt="Marek Hanzal, creator of Serakki."
				/>
				<p>
					<strong>Hi, I’m Marek. I’m making Serakki.</strong> I love wild ideas and
					carefully thought-out details. Making a game has been a dream of mine for a long
					time. I’m taking my time to make something I’m proud of — and I hope you’ll feel
					at home here.
				</p>
			</div>
			<div
				className="maker-credits"
				id="credits"
			>
				<p>
					Created by Marek Hanzal. Authorship and direction of the architecture, code and
					product are mine, with help from these tools and resources.
				</p>
				<dl className="flex gap-12">
					<div>
						<dt>Game assets</dt>
						<dd>
							<a href="https://openai.com/">GPT Images 2.5 ↗</a>
						</dd>
					</div>
					<div>
						<dt>Music</dt>
						<dd>
							<a href="https://suno.com/">Suno ↗</a>
						</dd>
					</div>
					<div>
						<dt>Development assistance</dt>
						<dd>
							<a href="https://openai.com/">GPT 5.4–5.6 &amp; Astra ↗</a>
						</dd>
					</div>
					<div>
						<dt>Some sound effects</dt>
						<dd>
							<a href="https://mixkit.co/">Mixkit ↗</a> &amp;{" "}
							<a href="https://kenney.nl/">Kenney ↗</a>
						</dd>
					</div>
				</dl>
			</div>
		</div>
	);
}
