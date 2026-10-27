import { Cause, Effect } from "effect";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import {
	clearSaveMock,
	clickControl,
	createGameFxMock,
	createHarness,
	loadRoute,
	packageId,
	renderRouter,
} from "../GameLoadRouteLifecycle.test/fixture";

export const observed: {
	retryFn: (() => void) | undefined;
	fatal: unknown;
} = {
	retryFn: undefined,
	fatal: undefined,
};
export const readRetryFn = () => {
	if (!observed.retryFn) throw new Error("Missing Retry cleanup callback.");
	return observed.retryFn;
};
export const readFatalFn = () => observed.fatal;
export const mountFailureFn = async () => {
	observed.retryFn = undefined;
	observed.fatal = undefined;
	createGameFxMock.mockReturnValue(
		Effect.fail(
			new GameSaveBootstrapError({
				cause: new Error("Invalid save"),
				saveKey: {
					packageId,
				},
			}),
		),
	);
	clearSaveMock.mockRejectedValue(new Error("Cleanup refused"));
	const f = createHarness(`/desktop/action/load-game/${packageId}`);
	await loadRoute(f.router);
	const container = await renderRouter(f.router);
	await clickControl(container, {
		action: "clear failed save and exit",
	});
	if (!container.textContent?.includes("Save recovery failed"))
		throw new Error("Recovery failure did not mount.");
	return {
		...f,
		container,
		retryFn: readRetryFn(),
	};
};
export const recoveryCause = Cause.combine(
	Cause.fail(new Error("Router request rejected")),
	Cause.die(new Error("Router defect")),
);

export {
	clearSaveMock,
	packageId,
	setUpGameLoadRouteTest,
	tearDownGameLoadRouteTest,
} from "../GameLoadRouteLifecycle.test/fixture";
