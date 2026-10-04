import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import { useScrollArtworkController } from "../../scroll-artwork/ui/useScrollArtworkController";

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
			className="mobile-experience-character"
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
			/>
		</div>
	);
}
