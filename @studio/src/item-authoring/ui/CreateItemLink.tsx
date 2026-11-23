import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { forwardRef, type ReactNode } from "react";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { useCreateItemLinkController } from "./useCreateItemLinkController";

interface CreateItemLinkProps extends useCreateItemLinkController.Props {
	readonly children: ReactNode;
	readonly className?: string;
	readonly dataUi?: string;
	readonly defaultTitle?: string;
	readonly variant: "primary" | "link";
}

/** Carries explicit creation intent and its seed values into the item form. */
export const CreateItemLink = forwardRef<HTMLAnchorElement, CreateItemLinkProps>(
	function CreateItemLink(
		{ projectId, children, className, dataUi, defaultTitle, resourceUid, shortcut, variant },
		forwardedRef,
	) {
		const controller = useCreateItemLinkController(
			{
				projectId,
				resourceUid,
				shortcut,
			},
			forwardedRef,
		);
		const Component = variant === "primary" ? PrimaryButtonLink : LinkButtonLink;
		return (
			<Component
				data-action="create item"
				disabled={controller.disabled}
				onClick={controller.onClickFn}
				ref={controller.linkRef}
				to="/studio/$projectId/items/new"
				params={{
					projectId,
				}}
				search={{
					defaultTitle,
					resourceUid,
				}}
				className={className}
				data-ui={dataUi}
			>
				{children}
			</Component>
		);
	},
);
