import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-playground/fn/readWebsiteImageSourceFn";
import { useScrollArtworkController } from "~web/scroll-artwork/ui/useScrollArtworkController";

const initialSource = readWebsiteImageSourceFn("world-unicorn");
const variants = [
	{
		source: readWebsiteImageSourceFn("world-leprechaun"),
	},
];

/** This mobile instance owns its painted visit and final pose independently of desktop. */
export function MobileExperienceCharacter() {
	const character = useScrollArtworkController({
		initialSource,
		variants,
	});
	return (
		<div
			ref={character.hostRef}
			className="drop-shadow-[0_8px_14px_color-mix(in_srgb,var(--color-accent)_20.784%,transparent)] absolute w-[clamp(145px,_39vw,_195px)] right-0 top-[-40px] pointer-events-none aspect-square"
			data-ui="MobileExperienceCharacter"
			data-ui-character={
				character.artwork.source === initialSource ? "unicorn" : "leprechaun"
			}
		>
			<ArtworkImage
				src={character.artwork.source}
				width="640"
				height="640"
				loading="lazy"
				alt={
					character.artwork.source === initialSource
						? "Pink-maned unicorn from Serakki's fantasy world."
						: "Leprechaun from Serakki's fantasy world."
				}
				className="object-contain w-full h-full"
			/>
		</div>
	);
}
