import type { ArtworkCardProps } from "~/ui/type/ArtworkCardProps";
import type { HTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";

import { artworkCardClassName } from "~/ui/constant/artworkCardClassName";
import { ArtworkCardContent } from "./ArtworkCardContent";

/** Presents artwork-first discovery without implying an unavailable navigation action. */
export const ArtworkCard = ({
	artwork,
	className,
	corner,
	cornerEnd,
	description,
	details,
	label,
	...props
}: ArtworkCardProps & HTMLAttributes<HTMLElement>) => (
	<article
		{...props}
		data-ui="ArtworkCard"
		className={twMerge(artworkCardClassName, className)}
	>
		<ArtworkCardContent
			artwork={artwork}
			corner={corner}
			cornerEnd={cornerEnd}
			description={description}
			details={details}
			label={label}
		/>
	</article>
);
