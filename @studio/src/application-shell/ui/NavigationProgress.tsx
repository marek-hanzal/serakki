import { useRouterState } from "@tanstack/react-router";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import "./navigation-progress.css";

/** Router foreground work is the only loading authority; CSS owns the illustrative progress. */
export function NavigationProgress() {
	const pending = useRouterState({
		select: (state) => state.status === "pending",
	});
	return (
		<div
			{...readDataUiFn({
				dataUi: "NavigationProgress",
				state: {
					pending,
				},
			})}
		/>
	);
}
