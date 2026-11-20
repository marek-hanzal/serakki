import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { forwardRef, type ReactNode } from "react";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { useCreateItemLinkController } from "./useCreateItemLinkController";

interface CreateItemLinkProps extends useCreateItemLinkController.Props {
	readonly children: ReactNode;
	readonly className?: string;
	readonly dataUi?: string;
	readonly variant?: "default" | "primary" | "link";
}

/** Carries explicit creation intent and its seed values into the item form. */
export const CreateItemLink = forwardRef<HTMLAnchorElement, CreateItemLinkProps>(
	function CreateItemLink(
		{
			projectId,
			children,
			className,
			dataUi,
			defaultTitle,
			resourceUid,
			shortcut,
			variant = "default",
		},
		forwardedRef,
	) {
		const studioEntry = useStudioEntry();
		const controller = useCreateItemLinkController(
			{
				projectId,
				defaultTitle,
				resourceUid,
				shortcut,
			},
			forwardedRef,
		);
		const Component = {
			default: ButtonLink,
			primary: PrimaryButtonLink,
			link: LinkButtonLink,
		}[variant];
		return (
			<Component
				data-action="create item"
				disabled={controller.disabled}
				onClick={controller.onClickFn}
				from={studioEntry}
				ref={controller.linkRef}
				to="./items/new"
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
