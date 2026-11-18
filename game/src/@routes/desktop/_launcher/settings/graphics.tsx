import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { SettingsGraphics } from "~/application-settings/ui/SettingsGraphics";

export const Route = createFileRoute("/desktop/_launcher/settings/graphics")({
	component: createClientOnlyFn(SettingsGraphics),
});
