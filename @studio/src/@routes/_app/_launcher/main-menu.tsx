import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowRight, FolderKanban, Info, LogOut, Settings2 } from "lucide-react";
import { LauncherPageLayout } from "~studio/launcher/ui/LauncherPageLayout";
import { MenuStyle } from "~/primitive/constant/MenuStyle";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { requestRendererCloseFx } from "~/application-runtime/fx/requestRendererCloseFx";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";

export const Route = createFileRoute("/_app/_launcher/main-menu")({
	component: createClientOnlyFn(() => (
		<LauncherPageLayout page="main-menu">
			<nav
				className="grid w-full gap-5"
				data-ui="StudioMainMenu"
			>
				<PrimaryButtonLink
					data-action="open my projects"
					to="/projects"
					preload="render"
					className={MenuStyle.primaryAction}
				>
					<span className="inline-flex items-center gap-3">
						<FolderKanban className="size-5" />
						My Projects
					</span>
					<ArrowRight className="size-5 transition-transform group-hover:translate-x-1" />
				</PrimaryButtonLink>
				<div className="grid gap-1 border-t border-line/70 pt-4">
					<LinkButtonLink
						data-action="open settings"
						to="/settings"
						className={MenuStyle.action}
					>
						<Settings2 className="size-5" />
						Settings
					</LinkButtonLink>
					<LinkButtonLink
						data-action="open about"
						to="/about"
						className={MenuStyle.action}
					>
						<Info className="size-5" />
						About
					</LinkButtonLink>
					<LinkButton
						data-action="exit studio"
						className={MenuStyle.action}
						onClick={() => RendererRuntime.runPromise(requestRendererCloseFx)}
					>
						<LogOut className="size-5" />
						Exit
					</LinkButton>
				</div>
				<p
					className="border-t border-line/70 px-4 pt-5 text-xs text-subtle"
					data-ui="SerakkiAppVersion"
				>
					v{SerakkiAppVersion}
				</p>
			</nav>
		</LauncherPageLayout>
	)),
});
