// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MyCatalog } from "../../../web/my/src/launcher/ui/MyCatalog";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("joins exact licenses, discards stale reads, and keeps unavailable license data distinct from missing grants", async () => {
	const catalogUrls = [
		"https://premium.example.test/",
	];
	const pending: {
		signal: AbortSignal;
		resolveFn: (value: Response) => void;
	}[] = [];
	let unavailable = false;
	const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
		if (new URL(String(input)).pathname === "/api/licenses") {
			if (unavailable)
				return new Response(null, {
					status: 503,
				});
			const signal = init?.signal;
			if (signal === undefined || signal === null)
				throw new Error("Missing license read signal.");
			return new Promise<Response>((resolveFn) =>
				pending.push({
					signal,
					resolveFn,
				}),
			);
		}
		return Response.json({
			url: catalogUrls[0],
			channel: "premium",
			games: [
				"serakki",
				"serakki-mini",
			].map((projectId) => ({
				projectId,
				title: projectId,
				runtime: "game",
				version: "1.0",
				hash: "a".repeat(64),
				packUrl: `${catalogUrls[0]}${projectId}/pack.json`,
			})),
		});
	});
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const readLicenseFn = (id: string) =>
		element.querySelector(`[data-ui-project-id="${id}"] [data-ui="MyCatalogLicense"]`);
	const flushFn = () => new Promise((resolveFn) => setTimeout(resolveFn, 0));
	const refreshFn = () => {
		const button = element.querySelector('[data-ui="EditorSectionNavigationAction"] button');
		if (!(button instanceof HTMLButtonElement)) throw new Error("Missing refresh.");
		button.click();
	};
	try {
		await act(async () => {
			root.render(
				<MyCatalog
					apiUrl="https://api.example.test/api"
					catalogUrls={catalogUrls}
					fetchFn={fetchFn}
				/>,
			);
			await flushFn();
		});
		expect(pending).toHaveLength(1);
		expect(readLicenseFn("serakki")?.getAttribute("data-ui-status")).toBe("loading");
		await act(async () => {
			refreshFn();
			await flushFn();
		});
		expect(pending[0].signal.aborted).toBe(true);
		const from = "2099-01-01T00:00:00.000Z";
		await act(async () => {
			pending[1].resolveFn(
				Response.json([
					{
						license: "serakki",
						from,
						to: null,
					},
				]),
			);
			await flushFn();
		});
		expect(readLicenseFn("serakki")?.getAttribute("data-ui-status")).toBe("scheduled");
		expect(readLicenseFn("serakki")?.querySelector("time")?.dateTime).toBe(from);
		expect(readLicenseFn("serakki-mini")?.getAttribute("data-ui-status")).toBe("missing");
		await act(async () => {
			pending[0].resolveFn(
				Response.json([
					{
						license: "serakki-mini",
						from: null,
						to: null,
					},
				]),
			);
			await flushFn();
		});
		expect(readLicenseFn("serakki")?.getAttribute("data-ui-status")).toBe("scheduled");
		expect(readLicenseFn("serakki-mini")?.getAttribute("data-ui-status")).toBe("missing");
		unavailable = true;
		await act(async () => {
			refreshFn();
			await flushFn();
		});
		expect(readLicenseFn("serakki")?.getAttribute("data-ui-status")).toBe("error");
		expect(element.querySelectorAll('[data-ui="ArtworkCard"]')).toHaveLength(2);
		await act(async () => {
			unavailable = false;
			refreshFn();
			await flushFn();
		});
		await act(() => root.unmount());
		expect(pending[2].signal.aborted).toBe(true);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});
