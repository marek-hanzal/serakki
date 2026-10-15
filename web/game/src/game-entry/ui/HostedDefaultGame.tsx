import { useContext } from "react";
import { GameDocumentAdmissionContext } from "./GameDocumentAdmissionContext";
import { GameFailure } from "./GameFailure";
import { useHostedDefaultGameController } from "./useHostedDefaultGameController";

export const HostedDefaultGame = () => {
	const failure = useHostedDefaultGameController();
	const admission = useContext(GameDocumentAdmissionContext);
	if (failure === undefined) return <main data-ui="HostedGameLoading">Selecting game…</main>;
	if (admission.kind !== "ready")
		throw new Error("Game route requires admitted document ownership.");
	return (
		<GameFailure
			error={failure.error}
			reloadFn={admission.reloadFn}
			returnToMyFn={admission.returnToMyFn}
		/>
	);
};
