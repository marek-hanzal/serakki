import type { AnyRouter, RegisteredRouter } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import type { ButtonLinkProps } from "~/primitive/type/ButtonLinkProps";
import { hasModifierKeyFn } from "~/primitive/fn/hasModifierKeyFn";
import { useStudioHistoryBack } from "~studio/authoring-shell/ui/useStudioHistoryBack";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";

const studioBackLinkClassName =
	"min-h-0 shrink-0 border-0 bg-transparent p-1 shadow-none hover:border-transparent hover:bg-transparent active:bg-transparent";

/** Presents the shared Studio back action without inventing per-page navigation semantics. */
export const StudioHistoryBackButton = <
	TRouter extends AnyRouter = RegisteredRouter,
	const TFrom extends string = string,
	const TTo extends string | undefined = undefined,
	const TMaskFrom extends string = TFrom,
	const TMaskTo extends string = "",
>(
	props: ButtonLinkProps<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> & {
		readonly children?: ReactNode;
		readonly onFallbackFn?: () => void;
	},
) => {
	const onFallbackFn = props.onFallbackFn;
	// A fresh typed copy preserves Router's conditional Params/Search contract through this wrapper.
	const linkProps: typeof props = {
		...props,
	};
	Reflect.deleteProperty(linkProps, "onFallbackFn");
	const historyBackFn = useStudioHistoryBack();
	const navigation = useStudioShellNavigation();
	return (
		<ButtonLink<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>
			data-action="go back"
			{...linkProps}
			disabled={props.disabled || !navigation.enabled}
			className={props.className ?? studioBackLinkClassName}
			onClick={(event) => {
				const handlesCurrentTabClick =
					!event.defaultPrevented &&
					event.button === 0 &&
					!hasModifierKeyFn(event) &&
					(event.currentTarget.target === "" || event.currentTarget.target === "_self") &&
					!event.currentTarget.hasAttribute("download");
				if (!handlesCurrentTabClick) {
					props.onClick?.(event);
					return;
				}
				if (
					historyBackFn(() => {
						if (onFallbackFn === undefined) {
							props.onClick?.(event);
							return;
						}
						event.preventDefault();
						onFallbackFn();
					})
				)
					event.preventDefault();
			}}
			preload={false}
			replace
		>
			{props.children ?? <ArrowLeft className="size-7" />}
		</ButtonLink>
	);
};
