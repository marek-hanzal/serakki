import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { Hydrate } from "@tanstack/react-start";
import { media } from "@tanstack/react-start/hydration";
import { BoardDemo } from "../../board-demo/ui/BoardDemo";
import { desktopMediaQuery } from "../../viewport/ui/useDesktopViewport";

export function SerakkiExperience() {
	return (
		<section
			className="home-experience"
			data-ui="SerakkiExperience"
			id="serakki"
		>
			<div className="experience-introduction">
				<div className="experience-copy">
					<h2>
						Serakki,
						<br />
						<em>all the way.</em>
					</h2>
					<p>
						The original Serakki world: more discoveries, stranger combinations — and
						the Editor to make a world of your own.
					</p>
					<p className="experience-status">
						The full game is in development.{" "}
						<a href="https://discord.gg/XtjRQgbdrK">Follow along ↗</a>
					</p>
				</div>
			</div>
			<div className="experience-playground">
				<ArtworkImage
					className="experience-portal"
					src={readWebsiteImageSourceFn("world-industrial-portal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt="A glowing portal into Serakki’s machinery and workshops."
				/>
				<ArtworkImage
					className="experience-pickaxe"
					src={readWebsiteImageSourceFn("world-pickaxe")}
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
				<ArtworkImage
					className="experience-crystal"
					src={readWebsiteImageSourceFn("world-amethyst")}
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
				<div
					className="experience-board"
					id="gameplay"
				>
					<Hydrate when={media(desktopMediaQuery)}>
						<BoardDemo demo="gameplay" />
					</Hydrate>
				</div>
			</div>
		</section>
	);
}
