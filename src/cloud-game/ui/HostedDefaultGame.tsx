import { useCloudGameNavigation } from "./useCloudGameNavigation";
import { GameFailure } from "./GameFailure";
import { useHostedDefaultGameController } from "./useHostedDefaultGameController";

export const HostedDefaultGame = () => {
	const failure = useHostedDefaultGameController();
	const navigation = useCloudGameNavigation();
	if (failure === undefined) return <main data-ui="HostedGameLoading">Selecting game…</main>;
	return (
		<GameFailure
			error={failure.error}
			reloadFn={navigation.reloadFn}
			returnToMyFn={navigation.returnToMyFn}
		/>
	);
};
