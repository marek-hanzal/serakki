import { SettingsPanel } from "~/application-settings/ui/SettingsPanel";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createFileRoute, Outlet, useNavigate, useRouter } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { useMemo } from "react";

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
	beforeLoad: ({ context }) => ({
		developerMode: context.rendererRuntime.runSync(DeveloperMode),
	}),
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
		const { developerMode } = Route.useRouteContext();
		const model = useSettingsModel({
			onBackFx,
		});

		return (
			<LauncherPageLayout page="settings">
				<ModelProvider model={model}>
					<SettingsPanel
						tabs={sections
							.filter(
								(section) =>
									section.to !== "/desktop/settings/dev" || developerMode,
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
						contentTransitionName="serakki-settings-content"
					>
						<Outlet />
					</SettingsPanel>
				</ModelProvider>
			</LauncherPageLayout>
		);
	}),
});
