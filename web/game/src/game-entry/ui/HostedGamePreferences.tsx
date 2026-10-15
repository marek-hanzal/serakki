import { Effect } from "effect";
import { useMemo } from "react";
import { ModelProvider } from "~/application-settings/ui/ModelContext";
import { SettingsGame } from "~/application-settings/ui/SettingsGame";
import { SettingsSound } from "~/application-settings/ui/SettingsSound";
import { SettingsStatus } from "~/application-settings/ui/SettingsStatus";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";
import { Button } from "~/ui/ui/Button";

/** Browser navigation and frame surround the same settings model and preference bodies as desktop. */
export const HostedGamePreferences = ({ onBackFn }: { readonly onBackFn: () => void }) => {
	const onBackFx = useMemo(
		() => Effect.sync(onBackFn),
		[
			onBackFn,
		],
	);
	const model = useSettingsModel({
		onBackFx,
	});
	return (
		<ModelProvider model={model}>
			<main
				className="grid size-full place-items-center bg-canvas text-foreground"
				data-ui="HostedGamePreferences"
			>
				<section className="grid w-[34rem] gap-6 rounded-2xl border border-line-strong bg-modal p-6 shadow-2xl">
					<h1 className="text-xl font-semibold">Settings</h1>
					<SettingsSound />
					<SettingsGame />
					<SettingsStatus />
					<Button
						disabled={model.blocked}
						onClick={model.goBackFn}
					>
						Back to game
					</Button>
				</section>
			</main>
		</ModelProvider>
	);
};
