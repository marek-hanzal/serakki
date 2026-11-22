import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { ArtworkMaterialNotFoundError } from "~/artwork-material/error/ArtworkMaterialNotFoundError";
import { ItemArtwork } from "~/primitive/ui/ItemArtwork";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Detail shows the Material's flat albedo image, never a lit render; live readers pass the projected face, reference icons the Item's base face. */
export const ItemDetailArtwork = ({
	materialUid,
	className,
}: {
	readonly materialUid: IdSchema.Type;
	readonly className: string;
}) => {
	const game = useGameEngine();
	const material = readArtworkMaterialFn({
		materials: game.config.materials,
		uid: materialUid,
	});
	if (material === undefined)
		throw new ArtworkMaterialNotFoundError({
			materialUid,
		});
	return (
		<ItemArtwork
			className={className}
			sourceUrl={game.getResourceUrlFn(material.artworkUid)}
		/>
	);
};
