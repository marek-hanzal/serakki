import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { type CSSProperties, useRef, useState } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { type EdgeEasterEggPool } from "./EdgeEasterEggPool";

const animals = [
	{
		source: readWebsiteImageSourceFn("world-cow"),
		size: 76,
		facing: 1,
		airborne: false,
	},
	{
		source: readWebsiteImageSourceFn("world-pig"),
		size: 67,
		facing: 1,
		airborne: false,
	},
	{
		source: readWebsiteImageSourceFn("world-sheep"),
		size: 68,
		facing: 1,
		airborne: false,
	},
	{
		source: readWebsiteImageSourceFn("world-chicken"),
		size: 48,
		facing: 1,
		airborne: false,
	},
	{
		source: readWebsiteImageSourceFn("world-goose"),
		size: 54,
		facing: 1,
		airborne: false,
	},
	{
		source: readWebsiteImageSourceFn("world-dirty-pig"),
		size: 67,
		facing: 1,
		airborne: false,
	},
	{
		source: readWebsiteImageSourceFn("world-shorn-sheep"),
		size: 65,
		facing: 1,
		airborne: false,
	},
	{
		source: readWebsiteImageSourceFn("world-golden-goose"),
		size: 56,
		facing: 1,
		airborne: false,
	},
	{
		source: readWebsiteImageSourceFn("world-amethyst-cow"),
		size: 76,
		facing: -1,
		airborne: false,
	},
	{
		source: readWebsiteImageSourceFn("world-faith-cow"),
		size: 66,
		facing: -1,
		airborne: true,
	},
	{
		source: readWebsiteImageSourceFn("world-flying-pig"),
		size: 62,
		facing: 1,
		airborne: true,
	},
];

export const livestockAnimation = {
	sources: animals.map((animal) => animal.source),
	Scene: LivestockParade,
} satisfies EdgeEasterEggPool.Animation;

interface AnimalStyle extends CSSProperties {
	readonly "--herd-size": string;
	readonly "--herd-duration": string;
	readonly "--herd-delay": string;
	readonly "--herd-step-duration": string;
	readonly "--herd-bottom": string;
	readonly "--herd-facing": number;
}

function LivestockParade({ finishFn }: EdgeEasterEggPool.SceneProps) {
	const completed = useRef(new Set<number>());
	const [travellers] = useState(() => {
		// Every cassette includes all eleven healthy variants, plus a few extra stragglers.
		const cast = [
			...animals,
			...Array.from(
				{
					length: 4,
				},
				() => animals[Math.floor(Math.random() * animals.length)] ?? animals[0],
			),
		];
		for (let index = cast.length - 1; index > 0; index--) {
			const swap = Math.floor(Math.random() * (index + 1));
			const current = cast[index];
			const other = cast[swap];
			if (current === undefined || other === undefined) continue;
			cast[index] = other;
			cast[swap] = current;
		}
		return cast.map((animal, index) => ({
			...animal,
			direction: index % 2 === 0 ? "right" : "left",
			size: animal.size * (0.75 + Math.random() * 0.4),
			duration: 9 + Math.random() * 8,
			delay: index * 0.6 + Math.random() * 0.65,
			stepDuration: 0.35 + Math.random() * 0.35,
			bottom: animal.airborne ? 14 + Math.random() * 6 : -3 + Math.random() * 4,
		}));
	});

	return travellers.map((animal, index) => {
		const style: AnimalStyle = {
			"--herd-size": `${animal.size}px`,
			"--herd-duration": `${animal.duration}s`,
			"--herd-delay": `${animal.delay}s`,
			"--herd-step-duration": `${animal.stepDuration}s`,
			"--herd-bottom": `${animal.bottom}px`,
			"--herd-facing": animal.facing,
		};
		return (
			<div
				key={index}
				className="edge-herd-traveller"
				{...readDataUiFn({
					dataUi: "LivestockTraveller",
					state: {
						direction: animal.direction,
						airborne: animal.airborne,
					},
				})}
				style={style}
				onAnimationEnd={(event) => {
					if (
						event.target !== event.currentTarget ||
						event.animationName !== "edge-herd-cross"
					)
						return;
					completed.current.add(index);
					if (completed.current.size === travellers.length) finishFn();
				}}
			>
				<ArtworkImage
					src={animal.source}
					width="1254"
					height="1254"
					alt=""
				/>
			</div>
		);
	});
}
