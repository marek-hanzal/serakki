import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { SettingsStatus } from "~/application-settings/ui/SettingsStatus";
import { createFileRoute, Outlet, useNavigate, useRouter } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { useMemo } from "react";

import { BackButton } from "~/ui/ui/BackButton";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { ModelProvider } from "~/application-settings/ui/ModelProvider";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";

const sections = [
	{
		to: "/desktop/settings/common",
		label: "Common",
	},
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

const tabClassName =
	"min-h-9 rounded-lg border border-b-2 border-accent/20 border-b-accent/35 bg-accent/5 px-3 py-2 text-sm text-foreground shadow-none hover:bg-accent/10 data-[ui-selected=true]:border-accent/40 data-[ui-selected=true]:border-b-accent/75 data-[ui-selected=true]:bg-accent/15 data-[ui-selected=true]:text-accent data-[ui-selected=true]:hover:bg-accent/20";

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
						className="grid h-full min-h-0 grid-rows-[auto_auto_minmax(0,1fr)_auto_auto] gap-5"
						data-ui="Settings"
					>
						<header className="text-center">
							<h1 className="text-2xl font-semibold">{translate("Settings")}</h1>
						</header>

						<nav
							className="min-w-0 overflow-x-auto overscroll-x-contain"
							data-ui="SettingsSectionTabs"
						>
							<div className="flex min-w-max items-center gap-2 py-1">
								{sections
									.filter(
										(section) => section.to !== "/desktop/settings/dev" || developerMode,
									)
									.map((section) => (
										<ButtonLink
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
											className={tabClassName}
										>
											{translate(section.label)}
										</ButtonLink>
									))}
							</div>
						</nav>

						<div
							className="min-h-0 overflow-y-auto"
							data-ui="SettingsContent"
							style={{
								viewTransitionName: "serakki-settings-content",
							}}
						>
							<Outlet />
						</div>

						<SettingsStatus />

						<BackButton
							cursorIntent={model.blocked ? "progress" : undefined}
							disabled={model.blocked}
							onClick={model.goBackFn}
						/>
					</section>
				</ModelProvider>
			</LauncherPageLayout>
		);
	}),
});
