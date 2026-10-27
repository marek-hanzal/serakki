import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { SettingsStatus } from "~/application-settings/ui/SettingsStatus";
import { createFileRoute, Outlet, useNavigate, useRouter } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { useMemo } from "react";
import { ArrowLeft, Settings2 } from "lucide-react";

import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { ModelProvider } from "~/application-settings/ui/ModelProvider";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";

const sections = [
	{
		to: "/desktop/settings/game",
		label: "Game",
	},
	{
		to: "/desktop/settings/sound",
		label: "Sound",
	},
	{
		to: "/desktop/settings/dev",
		label: "Dev",
	},
] as const;

export const Route = createFileRoute("/desktop/_launcher/settings")({
	beforeLoad: ({ context }) => {
		// Bind the published Game; entering Settings never acquires a replacement.
		const resource = context.rendererRuntime.runSync(
			GameEngineResourceFx.pipe(Effect.flatMap((owner) => owner.currentFx)),
		);
		return {
			developerMode: context.rendererRuntime.runSync(DeveloperMode),
			settingsGame:
				resource !== null && resource.getCriticalFailureFn() === null
					? resource.game
					: undefined,
		};
	},
	/** Composes standalone Settings with history-aware route navigation. */
	component: createClientOnlyFn(() => {
		const { translate } = useGameTranslation();

		const router = useRouter();
		const navigateFn = useNavigate();
		const onBackFx = useMemo(() => {
			return Effect.suspend(() => {
				if (router.history.canGoBack()) {
					return Effect.callback<void, unknown>((resumeFn) => {
						// Browser Back acknowledges asynchronously; earlier route resolution is unrelated.
						let traversed = false;
						const stopHistoryFn = router.history.subscribe(({ action }) => {
							if (action.type === "BACK") traversed = true;
						});
						const stopResolvedFn = router.subscribe("onResolved", () => {
							if (!traversed) return;
							cleanupFn();
							resumeFn(Effect.void);
						});
						const cleanupFn = () => {
							stopHistoryFn();
							stopResolvedFn();
						};
						try {
							router.history.back();
						} catch (error) {
							cleanupFn();
							resumeFn(Effect.fail(error));
						}
						return Effect.sync(cleanupFn);
					});
				}
				return Effect.tryPromise({
					try: () =>
						navigateFn({
							to: "/desktop/main-menu",
							replace: true,
						}),
					catch: (error) => error,
				}).pipe(Effect.asVoid);
			});
		}, [
			navigateFn,
			router,
		]);
		const { settingsGame, developerMode } = Route.useRouteContext();
		const model = useSettingsModel({
			game: settingsGame,
			onBackFx,
		});

		return (
			<LauncherPageLayout page="settings">
				<ModelProvider model={model}>
					<section
						className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)_auto]"
						data-ui="Settings"
					>
						<header className="flex min-w-0 items-center gap-6 border-b border-line px-[var(--ak-panel-padding)] py-3">
							<h1 className="inline-flex shrink-0 items-center gap-2 text-lg font-semibold">
								<Settings2 className="size-5 text-accent" />
								{translate("Settings")}
							</h1>
							<nav
								className="min-w-0 overflow-x-auto overscroll-x-contain border-l border-line pl-3 text-sm"
								data-ui="SettingsSectionTabs"
							>
								<div className="flex min-w-max items-center gap-1">
									{sections
										.filter(
											(section) =>
												section.to !== "/desktop/settings/dev" ||
												developerMode,
										)
										.map((section) => (
											<LinkButtonLink
												data-action={`open ${section.label.toLowerCase()} settings`}
												key={section.to}
												to={section.to}
												disabled={model.blocked}
												onClick={model.onSectionClickFn}
												replace
												activeOptions={{
													exact: true,
												}}
												activeProps={{
													"data-ui-selected": true,
												}}
												className={sectionLinkClassName}
											>
												{translate(section.label)}
											</LinkButtonLink>
										))}
								</div>
							</nav>
						</header>

						<div
							className="min-h-0 overflow-y-auto overscroll-y-contain p-[var(--ak-panel-padding)]"
							data-ui="SettingsContent"
							style={{
								viewTransitionName: "serakki-settings-content",
							}}
						>
							<Outlet />
						</div>

						<footer className="flex items-center gap-4 border-t border-line px-[var(--ak-panel-padding)] py-3">
							<SettingsStatus />
							<LinkButton
								data-action="go back"
								className="inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted no-underline hover:bg-accent/10 hover:text-accent hover:no-underline"
								cursorIntent={model.blocked ? "progress" : undefined}
								disabled={model.blocked}
								onClick={model.goBackFn}
							>
								<ArrowLeft className="size-4" />
								{translate("Back")}
							</LinkButton>
						</footer>
					</section>
				</ModelProvider>
			</LauncherPageLayout>
		);
	}),
});
