import type { LinkComponent } from "@tanstack/react-router";
import { createElement } from "react";
import type { ButtonLinkProps } from "~/primitive/type/ButtonLinkProps";
import type { ButtonAnchor } from "~/primitive/type/ButtonAnchor";

export const createButtonLinkFn = (CreatedLink: LinkComponent<ButtonAnchor>) =>
	((props: ButtonLinkProps) =>
		createElement(CreatedLink, {
			...props,
			disabled: undefined,
			linkDisabled: props.disabled,
			preload: props.preload ?? "intent",
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: createElement loses createLink's generic route signature; the wrapper preserves route props and maps disabled/preload.
		} as never)) as LinkComponent<ButtonAnchor>;
