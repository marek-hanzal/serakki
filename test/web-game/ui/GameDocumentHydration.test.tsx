// @vitest-environment jsdom
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { GameDocumentAdmission } from "../../../web/game/src/game-entry/ui/GameDocumentAdmission";
import { GameDocumentAdmissionContext } from "../../../web/game/src/game-entry/ui/GameDocumentAdmissionContext";

const probes = vi.hoisted(() => ({
	renderRouteFn: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	Outlet: () => {
		probes.renderRouteFn();
		return <div data-ui="AdmittedRoute" />;
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"ready",
	"failed",
] as const)(
	"hydrates Start's pending shell after %s admission settles before React starts",
	async (kind) => {
		const container = document.createElement("div");
		container.innerHTML = renderToString(<GameDocumentAdmission />);
		document.body.append(container);
		const recoveries: unknown[] = [];
		const admission =
			kind === "ready"
				? {
						kind,
						returnToMyFn: vi.fn(),
						reloadFn: vi.fn(),
					}
				: {
						kind,
						error: new Error("Host acquisition failed before hydration."),
						reloadFn: vi.fn(),
					};
		const root = hydrateRoot(
			container,
			<GameDocumentAdmissionContext value={admission}>
				<GameDocumentAdmission />
			</GameDocumentAdmissionContext>,
			{
				onRecoverableError: (error) => recoveries.push(error),
			},
		);
		try {
			await act(async () => undefined);
			expect(recoveries).toEqual([]);
			expect(probes.renderRouteFn).toHaveBeenCalledTimes(kind === "ready" ? 1 : 0);
			expect(container.querySelector('[data-ui="HostedGameLoading"]')).toBeNull();
		} finally {
			await act(() => root.unmount());
			container.remove();
		}
	},
);
