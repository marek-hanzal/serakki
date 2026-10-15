import { createFileRoute } from "@tanstack/react-router";
import { SettingsGame } from "~/application-settings/ui/SettingsGame";

export const Route = createFileRoute("/_launcher/settings/game")({
	component: SettingsGame,
});
