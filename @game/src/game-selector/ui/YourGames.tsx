import { ArrowLeft, Library, PackageOpen, RefreshCw } from "lucide-react";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { YourGamesList } from "~/game-selector/ui/YourGamesList";
import { useGameDirectorySelectorActions } from "~/game-selector/ui/useGameDirectorySelectorActions";
import { MenuStyle } from "~/primitive/constant/MenuStyle";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { LauncherHero } from "~/launcher/ui/LauncherHero";

/** Player catalog; authored projects belong to Studio's My Projects. */
export const YourGames = () => {
	const { translate } = useGameTranslation();
	const actions = useGameDirectorySelectorActions();
	return (
		<LauncherPageLayout
			page="catalog"
			hero={
				<aside
					className="flex h-full min-h-0 flex-col gap-8 py-4"
					data-ui="YourGamesSidebar"
					style={{
						viewTransitionName: "serakki-launcher-navigation",
					}}
				>
					<LauncherHero compact />
					<div className={`${MenuStyle.action} text-accent`}>
						<Library className="size-5" />
						{translate("My Games")}
					</div>
					<LinkButton
						data-action="return to main menu"
						className={`${MenuStyle.action} mt-auto`}
						disabled={actions.blocked}
						onClick={actions.requestMainMenuFn}
					>
						<ArrowLeft className="size-5" />
						{translate("Back")}
					</LinkButton>
				</aside>
			}
		>
			<section
				className="flex h-full min-h-0 flex-col"
				data-ui="GameDirectorySelector"
			>
				<header className="flex shrink-0 items-center gap-4 border-b border-line/60 px-6 py-5">
					<h1 className="shrink-0 text-2xl font-semibold">{translate("My Games")}</h1>
					{actions.canImport ? (
						<>
							<span className="text-subtle">•</span>
							<PrimaryButton
								data-action="import game"
								className="min-h-9 gap-2 px-3 py-2 text-sm shadow-none"
								disabled={actions.blocked}
								data-ui="YourGamesGameDirectoryImport"
								onClick={actions.uploadFn}
							>
								<PackageOpen className="size-4" />
								{translate("Add a game")}
							</PrimaryButton>
						</>
					) : null}
					<LinkButton
						data-action="refresh games"
						disabled={actions.blocked}
						className="ml-auto inline-flex gap-2 px-3 py-2 text-sm text-muted"
						onClick={actions.refreshGamesFn}
					>
						<RefreshCw className="size-4" />
						{translate("Refresh")}
					</LinkButton>
				</header>
				{actions.actionError === undefined ? null : (
					<p className="mx-6 mt-3 text-sm text-danger">{String(actions.actionError)}</p>
				)}
				<Scrollable
					className="min-h-0 flex-1 overflow-x-hidden px-6 pb-6 pt-4"
					data-ui="YourGamesRowsScroll"
				>
					<YourGamesList
						blocked={actions.blocked}
						readBlockedFn={actions.readBlockedFn}
						state={actions.state}
						importCard={actions.importCard}
						onRemoveGameDirectoryFn={actions.removeGameDirectoryFn}
					/>
				</Scrollable>
			</section>
		</LauncherPageLayout>
	);
};
