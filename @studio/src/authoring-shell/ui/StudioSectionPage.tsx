import { Scrollable } from "~/primitive/ui/Scrollable";
import type { PropsWithChildren, ReactNode } from "react";
import { twMerge } from "tailwind-merge";

import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

type StudioSectionPageContentMode = "scroll" | "viewport";

/** Owns the one fixed Studio page header and the active route's content viewport. */
export const StudioSectionPage = ({
	children,
	contentClassName,
	contentMode = "scroll",
	fillContent = false,
	header,
	headerHidden = false,
	secondaryNavigation,
	scrollRestorationId = "studio-section-page",
}: PropsWithChildren<{
	readonly contentClassName?: string;
	readonly contentMode?: StudioSectionPageContentMode;
	readonly fillContent?: boolean;
	readonly header: ReactNode;
	readonly headerHidden?: boolean;
	readonly secondaryNavigation?: ReactNode;
	readonly scrollRestorationId?: string;
}>) => (
	<div
		className="grid h-full min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] data-[ui-header-hidden=true]:grid-rows-[minmax(0,1fr)] overflow-hidden"
		{...readDataUiFn({
			dataUi: "StudioSectionFrame",
			state: {
				headerHidden,
			},
		})}
	>
		<div
			hidden={headerHidden}
			className="relative z-20 grid shrink-0 items-center border-b border-line bg-[var(--ak-studio-background)] after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-2 after:bg-linear-to-b after:from-overlay/10 after:to-transparent"
			style={{
				viewTransitionName: "serakki-studio-section-navigation",
			}}
		>
			<div className="grid h-16 items-center px-3">{header}</div>
			{secondaryNavigation}
		</div>
		<Scrollable
			axis={contentMode === "scroll" ? "vertical" : "none"}
			className="data-[ui-fill-content=true]:flex data-[ui-fill-content=true]:flex-col data-[ui-content-mode=viewport]:overflow-hidden"
			data-scroll-restoration-id={contentMode === "scroll" ? scrollRestorationId : undefined}
			{...readDataUiFn({
				dataUi: "StudioSectionPage",
				state: {
					contentMode,
					fillContent,
					headerHidden,
				},
			})}
		>
			<div
				className={twMerge(
					"min-w-0 data-[ui-fill-content=true]:flex data-[ui-fill-content=true]:flex-1 data-[ui-fill-content=true]:flex-col data-[ui-content-mode=scroll]:p-3 data-[ui-content-mode=scroll]:pb-[50dvh] data-[ui-content-mode=viewport]:h-full data-[ui-content-mode=viewport]:min-h-0 data-[ui-content-mode=viewport]:overflow-hidden",
					contentClassName,
				)}
				{...readDataUiFn({
					dataUi: "StudioSectionPageContent",
					state: {
						contentMode,
						fillContent,
					},
				})}
			>
				{children}
			</div>
		</Scrollable>
	</div>
);
