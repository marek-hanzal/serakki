import { Cheats } from "~/game-cheat/ui/Cheats";
import { useHostedGameCheatsController } from "./useHostedGameCheatsController";

export const HostedGameCheats = () => {
	const controller = useHostedGameCheatsController();
	if (!controller.available) return null;
	return (
		<Cheats
			model={controller.model}
			onBackFn={controller.onBackFn}
		/>
	);
};
