import { createFileRoute } from "@tanstack/react-router";
import { SettingsGame } from "~/application-settings/ui/SettingsGame";

export const Route = createFileRoute("/desktop/_launcher/settings/game")({
	component: SettingsGame,
});
