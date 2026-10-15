import { createFileRoute } from "@tanstack/react-router";
import { SettingsSound } from "~/application-settings/ui/SettingsSound";

export const Route = createFileRoute("/desktop/_launcher/settings/sound")({
	component: SettingsSound,
});
