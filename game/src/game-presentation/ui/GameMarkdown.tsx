import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { MarkdownResourceImage } from "~/resource-delivery/ui/MarkdownResourceImage";
import { ResourceMarkdown } from "~/resource-delivery/ui/ResourceMarkdown";

/** Authored Game text borrows only correctly typed resources from this exact session. */
export const GameMarkdown = ({
	children,
	className,
}: Pick<ResourceMarkdown.Props, "children" | "className">) => {
	const game = useGameEngine();
	return (
		<ResourceMarkdown
			className={className}
			renderResourceFn={(reference, props) => (
				<MarkdownResourceImage
					reference={reference}
					src={
						game.resources.some(
							({ uid, type }) =>
								uid === reference.resourceUid && type === reference.resourceType,
						)
							? game.getResourceUrlFn(reference.resourceUid)
							: undefined
					}
					{...props}
				/>
			)}
		>
			{children}
		</ResourceMarkdown>
	);
};
