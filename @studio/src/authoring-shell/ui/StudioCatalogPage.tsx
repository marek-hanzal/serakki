import type { AnyRouter, RegisteredRouter } from "@tanstack/react-router";
import { type LucideIcon, Plus, SearchX } from "lucide-react";
import type { PropsWithChildren, ReactNode } from "react";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import type { ButtonLinkProps } from "~/primitive/type/ButtonLinkProps";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { Status } from "~/primitive/ui/Status";
import type { useStudioCatalogSearch } from "~studio/authoring-shell/ui/useStudioCatalogSearch";

export namespace StudioCatalogPage {
	export interface Empty {
		readonly icon: LucideIcon;
		readonly title: string;
		readonly description?: string;
	}
}

const readEmptyFn = ({
	count,
	emptyDescription,
	filterEmpty,
	icon,
	plural,
	query,
}: {
	readonly count: number;
	readonly emptyDescription?: string;
	readonly filterEmpty?: StudioCatalogPage.Empty;
	readonly icon: LucideIcon;
	readonly plural: string;
	readonly query: string;
}): StudioCatalogPage.Empty => {
	if (count === 0)
		return {
			icon,
			title: `No ${plural} yet`,
			description: emptyDescription,
		};
	if (filterEmpty !== undefined && query.trim() === "") return filterEmpty;
	return {
		icon: SearchX,
		title: `No matching ${plural}`,
		description: "Try a different search.",
	};
};

/** One Studio catalogue list: back, kind, search and New above the kind's entries or its empty state. */
export const StudioCatalogPage = <
	TRouter extends AnyRouter = RegisteredRouter,
	const TFrom extends string = string,
	const TTo extends string | undefined = undefined,
	const TMaskFrom extends string = TFrom,
	const TMaskTo extends string = "",
>({
	back,
	children,
	count,
	create,
	dataUi,
	emptyDescription,
	entity,
	filterEmpty,
	icon,
	matchCount,
	search,
	scrollRestorationId,
	secondaryNavigation,
	title,
}: PropsWithChildren<{
	readonly back: ReactNode;
	/** Every entry of the kind, before search and filters. */
	readonly count: number;
	readonly create: ButtonLinkProps<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> & {
		readonly "data-action": string;
	};
	readonly dataUi: string;
	/** Explains how to start when the kind has no entries yet. */
	readonly emptyDescription?: string;
	/** The singular lower-case kind, as in "New counter". */
	readonly entity: string;
	/** The active filter's empty state while no search narrows it further. */
	readonly filterEmpty?: StudioCatalogPage.Empty;
	readonly icon: LucideIcon;
	/** Entries the children render after search and filters. */
	readonly matchCount: number;
	readonly search: useStudioCatalogSearch.Output<unknown>;
	readonly scrollRestorationId?: string;
	readonly secondaryNavigation?: ReactNode;
	/** The plural kind, as in "Counters". */
	readonly title: string;
}>) => {
	const plural = title.toLowerCase();
	const createLink = (
		<PrimaryButtonLink<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>
			{...create}
			className="h-10 min-h-10 shrink-0 gap-2 px-3 py-2 text-sm"
		>
			<Plus className="size-4" />
			{`New ${entity}`}
		</PrimaryButtonLink>
	);
	return (
		<StudioSectionPage
			fillContent={matchCount === 0}
			scrollRestorationId={scrollRestorationId}
			header={
				<header className="flex min-w-0 items-center gap-2">
					{back}
					<StudioSectionTitle section={title} />
					<SearchInput
						value={search.query}
						onValueChangeFn={search.changeQueryFn}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui="StudioCatalogSearch"
						placeholder={`Search ${plural}... (${count})`}
					/>
					{createLink}
				</header>
			}
			secondaryNavigation={secondaryNavigation}
		>
			<div
				className="flex flex-1 flex-col gap-4"
				data-ui={dataUi}
			>
				{matchCount === 0 ? (
					<Status
						{...readEmptyFn({
							count,
							emptyDescription,
							filterEmpty,
							icon,
							plural,
							query: search.settledQuery,
						})}
						size="large"
						variant="flat"
						action={count === 0 ? createLink : undefined}
					/>
				) : null}
				{children}
			</div>
		</StudioSectionPage>
	);
};
