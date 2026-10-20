// @vitest-environment jsdom
import { act } from "react";
import { match } from "ts-pattern";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	captureCallbackFn,
	controls,
	createAuthFn,
	createFixtureFn,
} from "./DesktopDownloadButton.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const assignFn = vi.fn<(url: string) => void>();
let fixture: Awaited<ReturnType<typeof createFixtureFn>>;
beforeEach(async () => {
	controls.callbacks.length = 0;
	controls.duplicate = false;
	assignFn.mockReset();
	vi.stubGlobal(
		"window",
		new Proxy(window, {
			get: (target, key) =>
				key === "location"
					? {
							assign: assignFn,
						}
					: Reflect.get(target, key, target),
		}),
	);
	fixture = await createFixtureFn();
});
afterEach(async () => fixture.closeFn());

it("admits one issuance before React commits pending, then retries with a fresh audited request", async () => {
	const response = Promise.withResolvers<Response>();
	fixture.account.fetchFn.mockReturnValueOnce(response.promise);
	controls.duplicate = true;
	await fixture.clickFn();
	expect(fixture.account.fetchFn).toHaveBeenCalledOnce();
	expect(fixture.account.fetchFn.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
	controls.duplicate = false;
	await act(() =>
		response.resolve(
			new Response(null, {
				status: 503,
			}),
		),
	);
	expect(fixture.container.textContent).toContain("The download couldn’t start.");
	fixture.account.fetchFn.mockResolvedValueOnce(
		Response.json({
			url: "https://download.example.test/fresh",
		}),
	);
	await fixture.clickFn();
	expect(fixture.account.fetchFn).toHaveBeenCalledTimes(2);
	expect(assignFn).toHaveBeenCalledExactlyOnceWith("https://download.example.test/fresh");
	expect(fixture.container.textContent).not.toContain("The download couldn’t start.");
});

const ownerBoundaries = [
	"file",
	"account",
	"source",
	"registry",
	"leave",
] as const;
const replaceOwnerFn = (boundary: (typeof ownerBoundaries)[number], replacement: BrowserAuth) =>
	match(boundary)
		.with("file", () =>
			fixture.renderFn({
				file: "serakki-macos-arm64.dmg",
			}),
		)
		.with("account", () =>
			fixture.renderFn({
				auth: replacement,
			}),
		)
		.with("source", () =>
			act(() =>
				fixture.router.navigate({
					to: "/my/serakki/home",
				}),
			),
		)
		.with("registry", () => fixture.replaceRegistryFn())
		.with("leave", () =>
			fixture.renderFn({
				show: false,
			}),
		)
		.exhaustive();

it.each(ownerBoundaries)(
	"rejects a retained callback after its %s owner retires",
	async (boundary) => {
		const callback = captureCallbackFn();
		const replacement = createAuthFn("account-B");
		await replaceOwnerFn(boundary, replacement);
		if (boundary === "leave") fixture.registry.dispose();
		await fixture.replayFn(callback);
		expect(fixture.account.fetchFn).not.toHaveBeenCalled();
		expect(replacement.fetchFn).not.toHaveBeenCalled();
		expect(assignFn).not.toHaveBeenCalled();
	},
);

it.each(ownerBoundaries)(
	"cannot launch an issued URL whose body finishes after %s replacement",
	async (boundary) => {
		const body = Promise.withResolvers<unknown>();
		const response = new Response(null);
		vi.spyOn(response, "json").mockReturnValue(body.promise);
		fixture.account.fetchFn.mockResolvedValueOnce(response);
		await fixture.clickFn();
		expect(response.json).toHaveBeenCalledOnce();
		const signal = fixture.account.fetchFn.mock.calls[0]?.[1]?.signal;
		const replacement = createAuthFn("account-B");
		await replaceOwnerFn(boundary, replacement);
		await act(() =>
			body.resolve({
				url: "https://download.example.test/old",
			}),
		);
		expect(assignFn).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(signal?.aborted).toBe(true));
		if (boundary !== "leave") {
			const fetchFn = boundary === "account" ? replacement.fetchFn : fixture.account.fetchFn;
			fetchFn.mockResolvedValueOnce(
				Response.json({
					url: "https://download.example.test/current",
				}),
			);
			await fixture.clickFn();
			expect(assignFn).toHaveBeenCalledExactlyOnceWith(
				"https://download.example.test/current",
			);
			expect(JSON.parse(String(fetchFn.mock.lastCall?.[1]?.body))).toEqual({
				file:
					boundary === "file"
						? "serakki-macos-arm64.dmg"
						: "serakki-mini-macos-arm64.dmg",
				source: boundary === "source" ? "/my/serakki/home" : "/my/downloads",
			});
		}
	},
);

it("blocks revoked account admission and an already issued result without relying on fetch honoring cancellation", async () => {
	fixture.account.isRevokedFn.mockReturnValue(true);
	await fixture.clickFn();
	expect(fixture.account.fetchFn).not.toHaveBeenCalled();
	fixture.account.isRevokedFn.mockReturnValue(false);
	const response = Promise.withResolvers<Response>();
	fixture.account.fetchFn.mockReturnValueOnce(response.promise);
	await fixture.clickFn();
	fixture.account.isRevokedFn.mockReturnValue(true);
	await act(() =>
		response.resolve(
			Response.json({
				url: "https://download.example.test/revoked",
			}),
		),
	);
	expect(assignFn).not.toHaveBeenCalled();
});

it("keeps an accepted current-file issuance alive when presentation alone becomes disabled", async () => {
	await fixture.renderFn({
		variant: "card",
		disabled: true,
	});
	await fixture.clickFn();
	expect(fixture.account.fetchFn).not.toHaveBeenCalled();
	await fixture.renderFn({
		disabled: false,
	});
	const response = Promise.withResolvers<Response>();
	fixture.account.fetchFn.mockReturnValueOnce(response.promise);
	await fixture.clickFn();
	await fixture.renderFn({
		disabled: true,
	});
	expect(fixture.account.fetchFn.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
	await act(() =>
		response.resolve(
			Response.json({
				url: "https://download.example.test/accepted",
			}),
		),
	);
	expect(assignFn).toHaveBeenCalledExactlyOnceWith("https://download.example.test/accepted");
	await fixture.clickFn();
	expect(fixture.account.fetchFn).toHaveBeenCalledOnce();
});
