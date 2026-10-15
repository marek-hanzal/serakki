import { createLink } from "@tanstack/react-router";
import { forwardRef, type AnchorHTMLAttributes } from "react";
import { twMerge } from "tailwind-merge";
import { ArtworkCard, ArtworkCardContent, artworkCardClassName } from "./ArtworkCard";

interface ArtworkCardLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement>, ArtworkCard.Props {
	readonly "data-ui"?: string;
}

const ArtworkCardAnchor = forwardRef<HTMLAnchorElement, ArtworkCardLinkProps>(
	({ artwork, className, corner, cornerEnd, description, details, label, ...props }, ref) => (
		<a
			{...props}
			ref={ref}
			data-ui={props["data-ui"] ?? "ArtworkCardLink"}
			className={twMerge(
				artworkCardClassName,
				"cursor-pointer transition-colors hover:bg-surface-raised",
				className,
			)}
		>
			<ArtworkCardContent
				artwork={artwork}
				corner={corner}
				cornerEnd={cornerEnd}
				description={description}
				details={details}
				label={label}
			/>
		</a>
	),
);

/** Shares artwork-first catalog cards while callers own their destination and image source. */
export const ArtworkCardLink = createLink(ArtworkCardAnchor);
