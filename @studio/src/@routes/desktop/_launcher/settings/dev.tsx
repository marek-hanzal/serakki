import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { SettingsDev } from "~studio/application-settings/ui/SettingsDev";
export const Route = createFileRoute("/desktop/_launcher/settings/dev")({
	beforeLoad: ({ context }) => {
		if (context.developerMode) return;
		throw redirect({
			to: "/desktop/settings/general",
			replace: true,
		});
	},
	component: createClientOnlyFn(SettingsDev),
});
