// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { act, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { expect, it, vi } from "vitest";
import { MyLayout } from "~/my/ui/MyLayout";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains a route's draft and accepted work across the viewport mask while blocking hidden global shortcuts", async () => {
	vi.stubGlobal("innerWidth", 1280);
	let mounts = 0;
	let releases = 0;
	const pending = Promise.withResolvers<void>();
	const shortcut = vi.fn();
	const activatePortal = vi.fn();
	function Workspace() {
		const [draft, setDraft] = useState("");
		const [saved, setSaved] = useState(false);
		useEffect(() => {
			mounts++;
			window.addEventListener("keydown", shortcut);
			return () => {
				releases++;
				window.removeEventListener("keydown", shortcut);
			};
		}, []);
		return (
			<>
				<input
					value={draft}
					onInput={(event) => setDraft(event.currentTarget.value)}
				/>
				<button
					data-action="accept work"
					onClick={() => {
						void pending.promise.then(() => setSaved(true));
					}}
				>
					Accept
				</button>
				<output>{saved ? "settled" : "waiting"}</output>
				{createPortal(
					<button
						data-action="portal work"
						onClick={activatePortal}
					>
						Portal work
					</button>,
					document.body,
				)}
			</>
		);
	}
	const parent = createRootRoute({
		component: () => (
			<MyLayout
				auth={{
					user: {
						id: "viewport-player",
						email: "player@example.test",
					},
					fetchFn: fetch,
					isRevokedFn: () => false,
					signOutFx: Effect.void,
				}}
			/>
		),
	});
	const child = createRoute({
		getParentRoute: () => parent,
		path: "/my/studio/draft",
		component: Workspace,
	});
	const router = createRouter({
		routeTree: parent.addChildren([
			child,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/my/studio/draft",
			],
		}),
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await act(async () => {
			await router.load();
			root.render(<RouterProvider router={router} />);
		});
		const input = container.querySelector("input");
		const button = container.querySelector("button");
		if (input === null || button === null) throw new Error("Workspace missing.");
		await act(async () => {
			input.value = "unsubmitted project rules";
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
			button.click();
		});
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "e",
			}),
		);
		expect(shortcut).toHaveBeenCalledOnce();
		await act(async () => {
			vi.stubGlobal("innerWidth", 1279);
			window.dispatchEvent(new Event("resize"));
		});
		expect(container.querySelector('[data-ui="MyViewportNotice"]')).not.toBeNull();
		expect(input.closest("[inert]")).not.toBeNull();
		const key = new KeyboardEvent("keydown", {
			key: "e",
			cancelable: true,
		});
		window.dispatchEvent(key);
		expect(shortcut).toHaveBeenCalledOnce();
		expect(key.defaultPrevented).toBe(false);
		const portal = document.querySelector('[data-action="portal work"]');
		if (!(portal instanceof HTMLButtonElement)) throw new Error("Portal missing.");
		portal.focus();
		portal.click();
		expect(activatePortal).not.toHaveBeenCalled();
		await act(async () => pending.resolve());
		expect(container.querySelector("output")?.textContent).toBe("settled");
		expect(router.state.location.pathname).toBe("/my/studio/draft");
		expect(mounts).toBe(1);
		expect(releases).toBe(0);
		await act(async () => {
			vi.stubGlobal("innerWidth", 1280);
			window.dispatchEvent(new Event("resize"));
		});
		expect(container.querySelector('[data-ui="MyViewportNotice"]')).toBeNull();
		expect(container.querySelector("input")).toBe(input);
		expect(input.value).toBe("unsubmitted project rules");
		expect(input.closest("[inert]")).toBeNull();
		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "e",
			}),
		);
		expect(shortcut).toHaveBeenCalledTimes(2);
		portal.click();
		expect(activatePortal).toHaveBeenCalledOnce();
	} finally {
		await act(async () => root.unmount());
		router.history.destroy();
		container.remove();
	}
	expect(releases).toBe(1);
});
