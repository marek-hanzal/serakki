import { Scrollable } from "~studio/ui/ui/Scrollable";
import type { PropsWithChildren, ReactNode } from "react";
import { LauncherScene } from "~studio/launcher/ui/LauncherScene";
import { MenuStyle } from "~studio/ui/constant/MenuStyle";

const launcherPagePresentation = {
	about: {
		content: "px-6 py-8",
		scroll: true,
		layout: "split-hero",
		panel: `${MenuStyle.shape} max-h-full w-full flex flex-col overflow-hidden`,
		viewTransitionName: "serakki-panel-about",
	},
	projects: {
		content: "h-full",
		scroll: false,
		layout: "split-catalog",
		panel: `${MenuStyle.panel} h-[min(40rem,100%)] max-h-full w-full overflow-hidden`,
		viewTransitionName: "serakki-panel-projects",
	},
	"main-menu": {
		content: "py-6",
		scroll: true,
		layout: "split-hero",
		panel: "max-h-full w-full flex flex-col overflow-hidden",
		viewTransitionName: "serakki-panel-main-menu",
	},
	settings: {
		content: "h-full",
		scroll: false,
		layout: "split-hero-wide",
		panel: `${MenuStyle.panel} h-[min(36rem,100%)] max-h-full w-full overflow-hidden`,
		viewTransitionName: "serakki-panel-settings",
	},
} as const;

type LauncherPage = keyof typeof launcherPagePresentation;

interface LauncherPageLayoutProps extends PropsWithChildren {
	readonly foregroundOverlay?: ReactNode;
	readonly hero?: ReactNode;
	readonly overlay?: ReactNode;
	readonly page: LauncherPage;
}

/** Owns each launcher page's frame, Hero composition and content surface. */
export const LauncherPageLayout = ({
	children,
	foregroundOverlay,
	hero,
	overlay,
	page,
}: LauncherPageLayoutProps) => {
	const presentation = launcherPagePresentation[page];
	return (
		<LauncherScene
			compactHero={page === "projects"}
			dataUi="LauncherPageLayout"
			foregroundOverlay={foregroundOverlay}
			hero={hero}
			layout={presentation.layout}
			overlay={overlay}
		>
			<section
				className={`relative min-h-0 min-w-0 outline-none ${presentation.panel}`}
				data-page={page}
				data-ui="LauncherPagePanel"
				style={{
					viewTransitionName: presentation.viewTransitionName,
				}}
			>
				<Scrollable
					axis={presentation.scroll ? "vertical" : "none"}
					className={`relative z-10 ${presentation.content}`}
					data-ui="LauncherPagePanelContent"
				>
					{children}
				</Scrollable>
			</section>
		</LauncherScene>
	);
};
