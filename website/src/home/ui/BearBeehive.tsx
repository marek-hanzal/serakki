import { EdgeEasterEgg } from "./EdgeEasterEgg";

const sources = [
	"/media/world/bear.png",
	"/media/world/beehive.png",
	"/media/world/bear-chased-by-bees.png",
];

export function BearBeehive() {
	return (
		<EdgeEasterEgg sources={sources}>
			<img
				className="edge-bees-hive"
				src={sources[1]}
				width="1254"
				height="1254"
				alt=""
			/>
			<div className="edge-bees-approaching">
				<img
					src={sources[0]}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
			<div className="edge-bees-fleeing">
				<img
					src={sources[2]}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
		</EdgeEasterEgg>
	);
}
