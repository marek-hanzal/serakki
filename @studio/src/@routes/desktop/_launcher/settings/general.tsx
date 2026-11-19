import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { SettingsGeneral } from "~studio/application-settings/ui/SettingsGeneral";

export const Route = createFileRoute("/desktop/_launcher/settings/general")({
	component: createClientOnlyFn(SettingsGeneral),
});
