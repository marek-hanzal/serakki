import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { PropsWithChildren } from "react";
import { twMerge } from "tailwind-merge";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";

/** Opens one artwork while preserving an Artwork-list search scoped to that resource. */
export const StudioArtworkDetailLink = ({
	children,
	className,
	resourceUid,
	filter = "all",
	query = String(resourceUid),
}: PropsWithChildren<{
	readonly className?: string;
	readonly resourceUid: number;
	readonly filter?: ArtworkCatalogFilterSchema.Type;
	readonly query?: string;
}>) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	return (
		<ButtonLink
			data-action={`open artwork ${resourceUid}`}
			from={studioEntry}
			to="./artwork/$resourceUid/detail/overview"
			params={{
				projectId: project.projectId,
				resourceUid,
			}}
			search={{
				filter,
				query,
			}}
			className={twMerge(
				"min-h-0 border-0 bg-transparent p-0 text-left font-normal text-accent shadow-none hover:bg-transparent hover:text-accent-hover",
				className,
			)}
			title={`Open artwork ${resourceUid}`}
		>
			{children}
		</ButtonLink>
	);
};
