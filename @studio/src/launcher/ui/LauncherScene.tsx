import type { MouseEventHandler, PropsWithChildren, ReactNode } from "react";
import { CursorClassName } from "~studio/ui/constant/CursorClassName";
import type { CursorSemantic } from "~studio/ui/type/CursorSemantic";
import { LauncherHero } from "~studio/launcher/ui/LauncherHero";
import { RouteBackdrop } from "~studio/application-shell/ui/RouteBackdrop";

const layoutClassNames = {
	"split-catalog":
		"mx-auto grid size-full min-h-0 min-w-0 max-w-7xl grid-cols-[14rem_minmax(0,1fr)] items-center gap-8",
	"split-hero-wide":
		"mx-auto grid size-full min-h-0 min-w-0 max-w-7xl grid-cols-[minmax(0,1fr)_32rem] items-center gap-12",
	"split-hero":
		"mx-auto grid size-full min-h-0 min-w-0 max-w-6xl grid-cols-[minmax(0,1fr)_24rem] items-center gap-12",
	centered:
		"flex size-full min-h-0 min-w-0 flex-col items-center justify-center gap-[var(--ak-viewport-gap)]",
	"fixed-hero":
		"grid size-full min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_minmax(0,2fr)] justify-items-center gap-[var(--ak-viewport-gap)]",
	"overlaid-hero": "grid size-full min-h-0 min-w-0 justify-items-center",
} as const;

const heroSlotClassNames = {
	"split-catalog": "flex h-[min(40rem,100%)] min-h-0 min-w-0 flex-col",
	"split-hero-wide": "flex min-h-0 min-w-0 w-full items-center justify-center",
	"split-hero": "flex min-h-0 min-w-0 w-full items-center justify-center",
	centered: "flex shrink-0 items-center justify-center",
	"fixed-hero": "flex min-h-0 w-full items-end justify-center",
	"overlaid-hero": "col-start-1 row-start-1 flex min-h-0 w-full items-start justify-center",
} as const;

const contentSlotClassNames = {
	"split-catalog": "flex h-full min-h-0 min-w-0 flex-col items-stretch justify-center",
	"split-hero-wide": "flex h-full min-h-0 min-w-0 flex-col items-stretch justify-center",
	"split-hero": "flex h-full min-h-0 min-w-0 flex-col items-stretch justify-center",
	centered: "flex min-h-0 min-w-0 flex-col items-center justify-center",
	"fixed-hero": "flex size-full min-h-0 min-w-0 flex-col items-center justify-start",
	"overlaid-hero":
		"relative z-10 col-start-1 row-start-1 flex size-full min-h-0 min-w-0 flex-col items-center justify-start",
} as const;

type LauncherSceneLayout = keyof typeof layoutClassNames;

interface LauncherSceneProps extends PropsWithChildren {
	readonly compactHero?: boolean;
	readonly cursor?: Extract<CursorSemantic, "default" | "wait">;
	readonly dataUi: string;
	readonly foregroundOverlay?: ReactNode;
	readonly hero?: ReactNode;
	readonly layout?: LauncherSceneLayout;
	readonly onClickFn?: MouseEventHandler<HTMLElement>;
	readonly overlay?: ReactNode;
}

/** Shared launcher/action composition with independently animated visual primitives. */
export const LauncherScene = ({
	children,
	compactHero = false,
	cursor,
	dataUi,
	foregroundOverlay,
	hero,
	layout = "centered",
	onClickFn,
	overlay,
}: LauncherSceneProps) => (
	<main
		className={`launcher-scene relative size-full min-h-0 min-w-0 overflow-hidden bg-canvas text-foreground${cursor === undefined ? "" : ` ${CursorClassName[cursor]}`}`}
		data-ui={dataUi}
		onClick={onClickFn}
	>
		<RouteBackdrop
			className="launcher-scene__backdrop absolute inset-0"
			dataUi="LauncherSceneBackdrop"
		/>
		<div
			className={`relative z-10 overflow-hidden p-[var(--ak-viewport-padding)] ${layoutClassNames[layout]}`}
			data-layout={layout}
			data-ui="LauncherSceneLayout"
		>
			<div
				className={heroSlotClassNames[layout]}
				data-ui="LauncherSceneHeroSlot"
			>
				{hero ?? <LauncherHero compact={compactHero} />}
			</div>
			<div
				className={contentSlotClassNames[layout]}
				data-ui="LauncherSceneContentSlot"
			>
				{children}
			</div>
		</div>
		{overlay === undefined ? null : (
			<div
				className="pointer-events-none absolute inset-0 z-[5] overflow-hidden"
				data-ui="LauncherSceneOverlay"
			>
				{overlay}
			</div>
		)}
		{foregroundOverlay === undefined ? null : (
			<div
				className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
				data-ui="LauncherSceneForegroundOverlay"
			>
				{foregroundOverlay}
			</div>
		)}
	</main>
);
