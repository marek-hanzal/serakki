import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { type EdgeEasterEggPool } from "./EdgeEasterEggPool";

const sources = [
	readWebsiteImageSourceFn("world-ghost"),
	readWebsiteImageSourceFn("world-lit-carved-pumpkin"),
	readWebsiteImageSourceFn("world-jack-o-lantern"),
];

export const ghostPumpkinAnimation = {
	sources,
	Scene: GhostPumpkin,
} satisfies EdgeEasterEggPool.Animation;

function GhostPumpkin({ finishFn }: EdgeEasterEggPool.SceneProps) {
	return (
		<>
			<div className="edge-ghost-traveller">
				<ArtworkImage
					src={sources[0]}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
			<ArtworkImage
				className="edge-ghost-pumpkin"
				src={sources[1]}
				width="1254"
				height="1254"
				alt=""
			/>
			<div
				className="edge-ghost-result"
				onAnimationEnd={(event) => {
					if (
						event.target === event.currentTarget &&
						event.animationName === "edge-ghost-depart"
					)
						finishFn();
				}}
			>
				<ArtworkImage
					src={sources[2]}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
		</>
	);
}
