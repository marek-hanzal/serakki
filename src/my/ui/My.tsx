import { BookOpen, Download, FolderKanban, Gamepad2, UserRound } from "lucide-react";
import type { PropsWithChildren } from "react";
import { Link, Outlet } from "@tanstack/react-router";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { SignOutButton } from "~/authentication/ui/SignOutButton";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tooltip } from "~/ui/ui/Tooltip";
import { WorkspaceNavigation, workspaceTabClassName } from "~/ui/ui/WorkspaceNavigation";

const pages = [
	{
		path: "/my/profile",
		title: "Profile",
		icon: UserRound,
	},
	{
		path: "/my/games",
		title: "My Games",
		icon: Gamepad2,
	},
	{
		path: "/my/serapacks",
		title: "Serapacks",
		icon: BookOpen,
	},
	{
		path: "/my/downloads",
		title: "Downloads",
		icon: Download,
	},
	{
		path: "/my/studio/home",
		title: "Studio",
		icon: FolderKanban,
	},
] as const;

/** Account navigation owns no Game, Editor or entitlement runtime. */
export const My = ({
	children,
	signOutFx,
}: PropsWithChildren<{
	readonly signOutFx: BrowserAuth["signOutFx"];
}>) => {
	return (
		<div
			className="grid h-full min-h-0 grid-cols-[auto_minmax(0,1fr)] overflow-hidden bg-[var(--ak-editor-background)] text-foreground"
			data-ui="My"
		>
			<WorkspaceNavigation
				dataUi="MyNavigation"
				commands={<SignOutButton signOutFx={signOutFx} />}
			>
				{pages.map(({ path, title, icon: Icon }) => (
					<Tooltip
						key={path}
						content={title}
						placement="right"
					>
						<Link
							data-action={`open ${title.toLowerCase()}`}
							to={path}
							className={workspaceTabClassName}
							activeOptions={{
								exact: true,
							}}
							activeProps={readDataUiFn({
								dataUi: "MyNavigationTab",
								state: {
									current: true,
								},
							})}
							inactiveProps={readDataUiFn({
								dataUi: "MyNavigationTab",
								state: {
									current: false,
								},
							})}
						>
							<Icon className="size-5" />
						</Link>
					</Tooltip>
				))}
			</WorkspaceNavigation>
			<main
				className="min-h-0 min-w-0 overflow-hidden"
				data-ui="MyContent"
			>
				{children === undefined ? <Outlet /> : children}
			</main>
		</div>
	);
};
