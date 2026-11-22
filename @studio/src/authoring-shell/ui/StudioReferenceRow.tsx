import type { AnyRouter, RegisteredRouter } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import type { ReactNode } from "react";
import type { ButtonLinkProps } from "~/primitive/type/ButtonLinkProps";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";

const rowClassName =
	"ak-list-row flex min-h-0 min-w-0 items-center justify-start gap-4 p-4 text-left";

/** Lays out one navigable or informational Studio list row: an owner or catalogue entry and its exact use or summary. */
export const StudioReferenceRow = <
	TRouter extends AnyRouter = RegisteredRouter,
	const TFrom extends string = string,
	const TTo extends string | undefined = undefined,
	const TMaskFrom extends string = TFrom,
	const TMaskTo extends string = "",
>({
	dataUi = "StudioReferenceRow",
	detail,
	leading,
	link,
	title,
	trailing,
}: {
	readonly dataUi?: string;
	readonly detail?: ReactNode;
	readonly leading?: ReactNode;
	readonly link?: ButtonLinkProps<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> & {
		readonly "data-action": string;
	};
	readonly title: ReactNode;
	readonly trailing?: ReactNode;
}) => {
	const content = (
		<>
			{leading}
			<span className="min-w-0 flex-1">
				<span className="block truncate text-sm font-semibold">{title}</span>
				{detail === undefined ? null : (
					<span className="mt-1 block text-xs font-normal leading-5 text-muted">
						{detail}
					</span>
				)}
			</span>
			{trailing}
		</>
	);
	return link === undefined ? (
		<div
			className={rowClassName}
			data-ui={dataUi}
		>
			{content}
		</div>
	) : (
		<ButtonLink<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>
			{...link}
			className={`${rowClassName} ak-list-row-interactive`}
			data-ui={dataUi}
		>
			{content}
			<ArrowRight className="size-4 shrink-0 text-muted" />
		</ButtonLink>
	);
};
