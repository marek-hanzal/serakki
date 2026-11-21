import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { SettingsDev } from "~/settings/ui/SettingsDev";
import { SettingsHardReset } from "~/settings/ui/SettingsHardReset";
export const Route = createFileRoute("/_app/_launcher/settings/dev")({
	beforeLoad: ({ context }) => {
		if (context.developerMode) return;
		throw redirect({
			to: "/settings/game",
			replace: true,
		});
	},
	component: createClientOnlyFn(() => (
		<SettingsDev>
			<SettingsHardReset />
		</SettingsDev>
	)),
});
