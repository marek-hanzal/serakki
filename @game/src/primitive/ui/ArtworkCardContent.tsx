import { twMerge } from "tailwind-merge";
import type { ArtworkCardProps } from "~/primitive/type/ArtworkCardProps";

/** Keeps the artwork, label and badges identical for linked and read-only catalog cards. */
export const ArtworkCardContent = ({
	artwork,
	artworkClassName,
	corner,
	cornerEnd,
	description,
	details,
	label,
}: ArtworkCardProps & {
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
