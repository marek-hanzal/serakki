import type { AnchorHTMLAttributes, ForwardRefExoticComponent, RefAttributes } from "react";
import type { readControlCursorSemanticFn } from "~studio/ui/fn/readControlCursorSemanticFn";

export namespace ButtonAnchor {
	export type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {
		readonly cursorIntent?: readControlCursorSemanticFn.Intent;
		readonly "data-ui"?: string;
		readonly linkDisabled?: boolean;
	};
}

export type ButtonAnchor = ForwardRefExoticComponent<
	ButtonAnchor.Props & RefAttributes<HTMLAnchorElement>
>;
