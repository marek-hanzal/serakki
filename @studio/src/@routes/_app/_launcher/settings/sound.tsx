import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { SettingsSound } from "~studio/application-settings/ui/SettingsSound";

export const Route = createFileRoute("/_app/_launcher/settings/sound")({
	component: createClientOnlyFn(SettingsSound),
});
