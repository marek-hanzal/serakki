import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { type EdgeEasterEggPool } from "./EdgeEasterEggPool";

const sources = [
	readWebsiteImageSourceFn("world-bear"),
	readWebsiteImageSourceFn("world-beehive"),
	readWebsiteImageSourceFn("world-bear-chased-by-bees"),
];

export const bearBeehiveAnimation = {
	sources,
	Scene: BearBeehive,
} satisfies EdgeEasterEggPool.Animation;

function BearBeehive({ finishFn }: EdgeEasterEggPool.SceneProps) {
	return (
		<>
			<ArtworkImage
				className="edge-bees-hive"
				onAnimationEnd={(event) => {
					if (event.animationName === "edge-chase-blur") finishFn();
				}}
				src={sources[1]}
				width="1254"
				height="1254"
				alt=""
			/>
			<div className="edge-bees-approaching">
				<ArtworkImage
					src={sources[0]}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
			<div className="edge-bees-fleeing">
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
