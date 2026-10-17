import { Navigate } from "@tanstack/react-router";
import { useCloudGameNavigation } from "./useCloudGameNavigation";
import { GameFailure } from "./GameFailure";
import { useHostedDefaultGameController } from "./useHostedDefaultGameController";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";

export const HostedDefaultGame = () => {
	const entry = useHostedDefaultGameController();
	const navigation = useCloudGameNavigation();
	if (entry === undefined) return <LoadingScreen />;
	if ("packageId" in entry)
		return (
			<Navigate
				to="/my/game/$packageId/board"
				params={{
					packageId: entry.packageId,
				}}
				search={{
					newGame: entry.newGame,
				}}
				replace
			/>
		);
	return (
		<GameFailure
			error={entry.error}
			reloadFn={navigation.reloadFn}
			returnToMyFn={navigation.returnToMyFn}
		/>
	);
};
