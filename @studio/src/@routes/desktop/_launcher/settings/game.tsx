import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { SettingsGame } from "~studio/application-settings/ui/SettingsGame";

export const Route = createFileRoute("/desktop/_launcher/settings/game")({
	component: createClientOnlyFn(SettingsGame),
});
