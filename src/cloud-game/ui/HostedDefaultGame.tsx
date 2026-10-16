import { useCloudGameNavigation } from "./useCloudGameNavigation";
import { GameFailure } from "./GameFailure";
import { useHostedDefaultGameController } from "./useHostedDefaultGameController";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";

export const HostedDefaultGame = () => {
	const failure = useHostedDefaultGameController();
	const navigation = useCloudGameNavigation();
	if (failure === undefined) return <LoadingScreen />;
	return (
		<GameFailure
			error={failure.error}
			reloadFn={navigation.reloadFn}
			returnToMyFn={navigation.returnToMyFn}
		/>
	);
};
