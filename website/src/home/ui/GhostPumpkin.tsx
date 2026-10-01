import { EdgeEasterEgg } from "./EdgeEasterEgg";

const sources = [
	"/media/world/ghost.png",
	"/media/world/lit-carved-pumpkin.png",
	"/media/world/jack-o-lantern.png",
];

export function GhostPumpkin() {
	return (
		<EdgeEasterEgg
			sources={sources}
			entryViewportInset={0.2}
		>
			<div className="edge-ghost-traveller">
				<img
					src={sources[0]}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
			<img
				className="edge-ghost-pumpkin"
				src={sources[1]}
				width="1254"
				height="1254"
				alt=""
			/>
			<div className="edge-ghost-result">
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
