import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-playground/fn/readWebsiteImageSourceFn";

const illustrations = [
	{
		image: "world-tree",
		className:
			"top-[2.5%] left-[-145px] [--ornament-size:calc(var(--scene-edge-size)_*_1.18)] [--ornament-tilt:-18deg] [--ornament-opacity:0.4]",
	},
	{
		image: "world-stone-deposit",
		className: "top-[9.2%] right-[-125px] [--ornament-tilt:14deg] [--ornament-opacity:0.3]",
	},
	{
		image: "world-amethyst",
		className:
			"top-[25%] left-[-70px] [--ornament-size:calc(var(--scene-edge-size)_*_0.7)] [--ornament-tilt:-24deg] [--ornament-blur:7px]",
	},
	{
		image: "world-coal-deposit",
		className:
			"top-[31%] right-[-155px] [--ornament-size:calc(var(--scene-edge-size)_*_1.12)] [--ornament-tilt:21deg] [--ornament-opacity:0.3]",
	},
	{
		image: "world-sand-deposit",
		className:
			"top-[41.5%] right-[-75px] [--ornament-size:calc(var(--scene-edge-size)_*_0.85)] [--ornament-tilt:-12deg] [--ornament-opacity:0.28]",
	},
	{
		image: "world-beehive",
		className: "top-[45%] left-[-130px] [--ornament-tilt:-17deg] [--ornament-opacity:0.4]",
	},
	{
		image: "world-jack-o-lantern",
		className:
			"top-[53.5%] right-[-50px] [--ornament-size:calc(var(--scene-edge-size)_*_0.75)] [--ornament-tilt:23deg] [--ornament-blur:8px]",
	},
	{
		image: "world-clay-deposit",
		className:
			"top-[60%] left-[-175px] [--ornament-size:calc(var(--scene-edge-size)_*_1.15)] [--ornament-tilt:9deg] [--ornament-opacity:0.28]",
	},
	{
		image: "world-magic-forge",
		className:
			"top-[77%] right-[-230px] [--ornament-size:calc(var(--scene-edge-size)_*_1.3)] [--ornament-tilt:16deg] [--ornament-blur:13px] [--ornament-opacity:0.3]",
	},
	{
		image: "world-pickaxe",
		className:
			"top-[83%] left-[-40px] [--ornament-size:calc(var(--scene-edge-size)_*_0.65)] [--ornament-tilt:-28deg] [--ornament-blur:7px] [--ornament-opacity:0.25]",
	},
	{
		image: "world-lantern",
		className: "top-[88.5%] right-[-90px] [--ornament-tilt:20deg] [--ornament-opacity:0.28]",
	},
] as const;

/** Static ornaments follow the complete page height, independently of section bounds. */
export function PageArtwork() {
	return (
		<div
			className="absolute inset-0 z-[-1] pointer-events-none select-none"
			data-ui="PageArtwork"
		>
			{illustrations.map(({ image, className }) => (
				<ArtworkImage
					key={image}
					className={`${className} absolute w-[var(--ornament-size,_var(--scene-edge-size))] h-[var(--ornament-size,_var(--scene-edge-size))] object-contain opacity-[var(--ornament-opacity,_0.35)] blur-[var(--ornament-blur,10px)] rotate-[var(--ornament-tilt,0deg)] [mask-image:radial-gradient(ellipse,black_35%,transparent_73%)]`}
					src={readWebsiteImageSourceFn(image)}
					width="640"
					height="640"
					loading="lazy"
					alt=""
				/>
			))}
		</div>
	);
}
