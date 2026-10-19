import type { HTMLAttributes, ReactNode } from "react";
import { twMerge } from "tailwind-merge";

export namespace ArtworkCard {
	export interface Props {
		readonly artwork: ReactNode;
		readonly corner?: ReactNode;
		readonly cornerEnd?: ReactNode;
		readonly label: string;
		readonly description?: ReactNode;
		readonly details?: ReactNode;
	}
}

export const artworkCardClassName =
	"group relative grid min-h-0 min-w-0 grid-rows-[minmax(12rem,1fr)_auto] overflow-hidden rounded-xl border-l-2 border-line-strong bg-surface-raised/60 text-left text-foreground";

/** Keeps the artwork, label and badges identical for linked and read-only catalog cards. */
export const ArtworkCardContent = ({
	artwork,
	artworkClassName,
	corner,
	cornerEnd,
	description,
	details,
	label,
}: ArtworkCard.Props & {
	readonly artworkClassName?: string;
}) => (
	<>
		{corner === undefined ? null : <span className="absolute left-3 top-3 z-10">{corner}</span>}
		{cornerEnd === undefined ? null : (
			<span className="absolute right-3 top-3 z-10">{cornerEnd}</span>
		)}
		<span
			className={twMerge(
				"grid min-h-48 grid-cols-1 place-items-center overflow-hidden p-4",
				artworkClassName,
			)}
		>
			{artwork}
		</span>
		<div className="flex min-w-0 items-end justify-between gap-3 px-3 py-2.5">
			<span className="min-w-0">
				<span className="block truncate font-semibold">{label}</span>
				{description === undefined ? null : (
					<span className="mt-1 block truncate text-xs text-subtle">{description}</span>
				)}
			</span>
			{details}
		</div>
	</>
);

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
}: ArtworkCard.Props & HTMLAttributes<HTMLElement>) => (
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
