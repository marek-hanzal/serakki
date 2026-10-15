import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";

const illustrations = [
	{
		image: "world-tree",
		className: "page-artwork-canopy",
	},
	{
		image: "world-stone-deposit",
		className: "page-artwork-stone",
	},
	{
		image: "world-amethyst",
		className: "page-artwork-crystal",
	},
	{
		image: "world-coal-deposit",
		className: "page-artwork-coal",
	},
	{
		image: "world-sand-deposit",
		className: "page-artwork-sand",
	},
	{
		image: "world-beehive",
		className: "page-artwork-hive",
	},
	{
		image: "world-jack-o-lantern",
		className: "page-artwork-pumpkin",
	},
	{
		image: "world-clay-deposit",
		className: "page-artwork-clay",
	},
	{
		image: "world-magic-forge",
		className: "page-artwork-forge",
	},
	{
		image: "world-pickaxe",
		className: "page-artwork-pickaxe",
	},
	{
		image: "world-lantern",
		className: "page-artwork-lantern",
	},
] as const;

/** Static ornaments follow the complete page height, independently of section bounds. */
export function PageArtwork() {
	return (
		<div
			className="page-artwork"
			data-ui="PageArtwork"
		>
			{illustrations.map(({ image, className }) => (
				<ArtworkImage
					key={image}
					className={className}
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
