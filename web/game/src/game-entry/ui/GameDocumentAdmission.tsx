import { Suspense, useContext } from "react";
import { Outlet, useHydrated } from "@tanstack/react-router";
import { GameDocumentAdmissionContext } from "./GameDocumentAdmissionContext";

/** A failed admission hydrates the same Start tree without importing gameplay owners. */
export const GameDocumentAdmission = () => {
	const admission = useContext(GameDocumentAdmissionContext);
	const hydrated = useHydrated();
	const pending = <main data-ui="HostedGameLoading">Opening Serakki…</main>;
	// Admission settles before hydrateRoot, while Start's SPA shell still owns the pending markup.
	if (!hydrated || admission.kind === "loading") return pending;
	if (admission.kind === "failed")
		return (
			<main data-ui="HostedGameFailure">
				Serakki could not open.{" "}
				<button
					type="button"
					onClick={admission.reloadFn}
				>
					Reload
				</button>
			</main>
		);
	return (
		<Suspense fallback={pending}>
			<Outlet />
		</Suspense>
	);
};
