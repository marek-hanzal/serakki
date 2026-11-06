import { RegistryContext } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { Effect } from "effect";
import { act, type ComponentProps, type MouseEventHandler } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import type { DesktopDownloadSchema } from "~/desktop-download/schema/DesktopDownloadSchema";
import { DesktopDownloadButton } from "~/desktop-download/ui/DesktopDownloadButton";
import { MyAuthContext } from "~/my/ui/MyAuthContext";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";

const capture = vi.hoisted(() => ({
	callbacks: new Array<MouseEventHandler<HTMLButtonElement>>(),
	duplicate: false,
}));
export const controls = capture;
vi.mock("~/ui/ui/LinkButton", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/ui/ui/LinkButton")>();
	return {
		...original,
		LinkButton: (props: ComponentProps<typeof original.LinkButton>) => {
			if (props.onClick) controls.callbacks.push(props.onClick);
			return (
				<original.LinkButton
					{...props}
					onClick={(event) => {
						props.onClick?.(event);
						if (controls.duplicate) props.onClick?.(event);
					}}
				/>
			);
		},
	};
});

export const createAuthFn = (id = "account-A") => ({
	user: {
		id,
		email: `${id}@example.test`,
	},
	fetchFn: vi.fn<typeof fetch>(() => new Promise(() => {})),
	isRevokedFn: vi.fn(() => false),
	signOutFx: Effect.void,
});

export const createFixtureFn = async () => {
	const parent = createRootRoute();
	const home = createRoute({
		getParentRoute: () => parent,
		path: "/my/mini/home",
	});
	const profile = createRoute({
		getParentRoute: () => parent,
		path: "/my/profile",
	});
	const router = createRouter({
		routeTree: parent.addChildren([
			home,
			profile,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/my/mini/home",
			],
		}),
	});
	await router.load();
	const account = createAuthFn();
	const registry = AtomRegistry.make();
	const registries = [
		registry,
	];
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let props: {
		file: DesktopDownloadSchema.Type;
		auth: BrowserAuth;
		disabled: boolean;
		visible: boolean;
		variant: "card" | "link";
		registry: AtomRegistry.AtomRegistry;
	} = {
		file: "serakki-mini-arm64.dmg",
		auth: account,
		disabled: false,
		visible: true,
		variant: "link",
		registry,
	};
	let replayFn: MouseEventHandler<HTMLButtonElement> | undefined;
	const renderFn = async (next: Partial<typeof props> = {}) => {
		props = {
			...props,
			...next,
		};
		await act(() =>
			root.render(
				<RouterContextProvider router={router}>
					<RegistryContext value={props.registry}>
						<MyAuthContext value={props.auth}>
							{props.visible && (
								<DesktopDownloadButton
									file={props.file}
									disabled={props.disabled}
									variant={props.variant}
								>
									Download
								</DesktopDownloadButton>
							)}
						</MyAuthContext>
					</RegistryContext>
					<button
						data-action="replay"
						onClick={(event) => replayFn?.(event)}
					/>
				</RouterContextProvider>,
			),
		);
	};
	const clickFn = async (selector = '[data-ui="DesktopDownloadButton"] button') => {
		const button = container.querySelector<HTMLButtonElement>(selector);
		if (!button) throw new Error(`Missing button: ${selector}`);
		await act(() => button.click());
	};
	await renderFn();
	return {
		router,
		account,
		registry,
		container,
		renderFn,
		replaceRegistryFn: async () => {
			const replacement = AtomRegistry.make();
			registries.push(replacement);
			await renderFn({
				registry: replacement,
			});
		},
		clickFn,
		replayFn: async (callback: MouseEventHandler<HTMLButtonElement>) => {
			replayFn = callback;
			await clickFn('[data-action="replay"]');
		},
		closeFn: async () => {
			await act(() => root.unmount());
			for (const entry of registries) entry.dispose();
			router.history.destroy();
			container.remove();
		},
	};
};

export const captureCallbackFn = () => {
	const callback = controls.callbacks.at(-1);
	if (!callback) throw new Error("Missing download callback.");
	return callback;
};
