import { SettingsPanel } from "~studio/application-settings/ui/SettingsPanel";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";

import { LinkButtonLink } from "~studio/ui/ui/LinkButtonLink";
import { sectionLinkClassName } from "~studio/ui/constant/sectionLinkClassName";
import { LauncherPageLayout } from "~studio/launcher/ui/LauncherPageLayout";
import { ModelProvider } from "~studio/application-settings/ui/ModelProvider";
import { useSettingsModel } from "~studio/application-settings/ui/useSettingsModel";
import { useLauncherSettingsBack } from "~studio/launcher/ui/useLauncherSettingsBack";

const sections = [
	{
		to: "/desktop/settings/general",
		label: "General",
	},
	{
		to: "/desktop/settings/graphics",
		label: "Graphics",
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
		const onBackFx = useLauncherSettingsBack();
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
