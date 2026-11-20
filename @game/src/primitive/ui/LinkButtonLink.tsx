import {
	type AnyRouter,
	createLink,
	type LinkComponent,
	type LinkComponentProps,
	type RegisteredRouter,
} from "@tanstack/react-router";
import {
	createElement,
	forwardRef,
	type AnchorHTMLAttributes,
	type MouseEventHandler,
} from "react";
import { twMerge } from "tailwind-merge";
import { CursorClassName } from "~/primitive/constant/CursorClassName";
import { LinkButtonClassName } from "~/primitive/constant/LinkButtonClassName";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

type LinkButtonAnchorProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
	readonly linkDisabled?: boolean;
	readonly "data-ui"?: string;
};

const LinkButtonAnchor = forwardRef<HTMLAnchorElement, LinkButtonAnchorProps>(
	({ className, linkDisabled = false, onClick: onClickFn, ...props }, ref) => {
		const handleClickFn: MouseEventHandler<HTMLAnchorElement> = (event) => {
			if (linkDisabled) {
				event.preventDefault();
				return;
			}
			onClickFn?.(event);
		};
		return (
			<a
				ref={ref}
				className={twMerge(
					LinkButtonClassName,
					"data-[ui-disabled=true]:text-muted data-[ui-disabled=true]:hover:text-muted data-[ui-disabled=true]:hover:no-underline",
					CursorClassName[linkDisabled ? "not-allowed" : "pointer"],
					className,
				)}
				{...props}
				onClick={handleClickFn}
				{...readDataUiFn({
					dataUi: props["data-ui"] ?? "LinkButtonLink",
					state: {
						disabled: linkDisabled,
					},
				})}
			/>
		);
	},
);
LinkButtonAnchor.displayName = "LinkButtonAnchor";

const CreatedLinkButtonLink = createLink(LinkButtonAnchor);

export namespace LinkButtonLink {
	export type Props<
		TRouter extends AnyRouter = RegisteredRouter,
		TFrom extends string = string,
		TTo extends string | undefined = undefined,
		TMaskFrom extends string = TFrom,
		TMaskTo extends string = "",
	> = LinkComponentProps<typeof LinkButtonAnchor, TRouter, TFrom, TTo, TMaskFrom, TMaskTo>;
}

/** Renders a routed anchor with the canonical inline-link affordance. */
export const LinkButtonLink = ((props: LinkButtonLink.Props) =>
	createElement(CreatedLinkButtonLink, {
		...props,
		disabled: undefined,
		linkDisabled: props.disabled,
		preload: props.preload ?? "intent",
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: createElement loses createLink's generic route signature; the wrapper preserves route props and maps disabled/preload.
	} as never)) as LinkComponent<typeof LinkButtonAnchor>;
