import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { type EdgeEasterEggPool } from "./EdgeEasterEggPool";

const wolfSources = [
	readWebsiteImageSourceFn("world-wolf"),
	readWebsiteImageSourceFn("world-sheep"),
	readWebsiteImageSourceFn("world-well-fed-wolf"),
];

export const wolfChaseAnimation = {
	sources: wolfSources,
	Scene: WolfChase,
} satisfies EdgeEasterEggPool.Animation;

function WolfChase({ finishFn }: EdgeEasterEggPool.SceneProps) {
	return (
		<div
			className="edge-chase-track"
			onAnimationEnd={(event) => {
				if (
					event.target === event.currentTarget &&
					event.animationName === "edge-chase-return"
				)
					finishFn();
			}}
		>
			<div className="edge-chase-wolf">
				<ArtworkImage
					src={wolfSources[0]}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
			<div className="edge-chase-sheep">
				<ArtworkImage
					src={wolfSources[1]}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
			<ArtworkImage
				className="edge-chase-fed"
				src={wolfSources[2]}
				width="1254"
				height="1254"
				alt=""
			/>
			<div className="edge-chase-returning">
				<ArtworkImage
					src={wolfSources[0]}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
		</div>
	);
}
