// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MyCatalog } from "~/my/ui/MyCatalog";
import { stripeLicensesQueryOptions } from "~/stripe/query/stripeLicensesQueryOptions";
import { packCatalogQueryOptions } from "~/pack-catalog/query/packCatalogQueryOptions";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";

const rpc = vi.hoisted(() => ({
	productsFn: vi.fn<() => Promise<never[]>>(async () => []),
	licensesFn: vi.fn<() => Promise<never[]>>(async () => []),
	catalogFn: vi.fn<
		(input: {
			readonly data: {
				readonly url: string;
			};
		}) => Promise<PackCatalogSchema.Type>
	>(async ({ data }) => ({
		url: data.url,
		channel: "premium",
		games: [],
	})),
}));
vi.mock("~/stripe/serverfn/StripeServerFns", () => ({
	stripeCatalogFn: rpc.productsFn,
	stripeLicensesFn: rpc.licensesFn,
}));
vi.mock("~/pack-catalog/serverfn/PackCatalogServerFns", () => ({
	packCatalogFn: rpc.catalogFn,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const source = "https://packs.example.test/";

it("starts independent Hub reads together and reuses the same account cache across navigation and duplicate observers", async () => {
	let releaseProductsFn: (() => void) | undefined;
	rpc.productsFn.mockImplementationOnce(
		() =>
			new Promise<never[]>((resolveFn) => {
				releaseProductsFn = () => resolveFn([]);
			}),
	);
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: {
				retry: false,
			},
		},
	});
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const renderFn = (copies: number) =>
		root.render(
			<QueryClientProvider client={queryClient}>
				<Suspense fallback={<div data-ui="Pending" />}>
					{Array.from(
						{
							length: copies,
						},
						(_, index) => (
							<MyCatalog
								key={index}
								userId="alice"
								catalogUrls={[
									source,
								]}
								fetchFn={fetch}
							/>
						),
					)}
				</Suspense>
			</QueryClientProvider>,
		);
	try {
		await act(() => renderFn(2));
		expect(rpc.productsFn).toHaveBeenCalledTimes(1);
		expect(rpc.licensesFn).toHaveBeenCalledTimes(1);
		expect(rpc.catalogFn).toHaveBeenCalledTimes(1);
		await act(async () => {
			releaseProductsFn?.();
		});
		await vi.waitFor(() =>
			expect(element.querySelectorAll('[data-ui="MyGameCatalog"]')).toHaveLength(2),
		);
		await act(() => renderFn(0));
		await act(() => renderFn(1));
		expect(rpc.productsFn).toHaveBeenCalledTimes(1);
		expect(rpc.licensesFn).toHaveBeenCalledTimes(1);
		expect(rpc.catalogFn).toHaveBeenCalledTimes(1);
	} finally {
		await act(async () => {
			await queryClient.cancelQueries();
			root.unmount();
			queryClient.clear();
		});
		element.remove();
	}
});

it("keeps source and account identities separate even when an older account read completes late", async () => {
	let finishFirstFn: ((catalog: PackCatalogSchema.Type) => void) | undefined;
	rpc.catalogFn.mockImplementationOnce(
		() =>
			new Promise((resolveFn) => {
				finishFirstFn = resolveFn;
			}),
	);
	const client = new QueryClient();
	const first = packCatalogQueryOptions({
		userId: "alice",
		url: source,
		fetchFn: fetch,
	});
	const next = packCatalogQueryOptions({
		userId: "bob",
		url: source,
		fetchFn: fetch,
	});
	const other = packCatalogQueryOptions({
		userId: "bob",
		url: "https://other.example.test/",
		fetchFn: fetch,
	});
	try {
		const pending = client.fetchQuery(first);
		const current = await client.fetchQuery(next);
		await client.fetchQuery(other);
		finishFirstFn?.({
			url: source,
			channel: "community",
			games: [],
		});
		await pending;
		expect(client.getQueryData(next.queryKey)).toEqual(current);
		expect(rpc.catalogFn).toHaveBeenCalledTimes(3);
	} finally {
		await client.cancelQueries();
		client.clear();
	}
});

it("reuses short-lived ownership presentation but retries failures and expired ownership without reloading every source", async () => {
	vi.useFakeTimers({
		toFake: [
			"Date",
		],
	});
	const client = new QueryClient();
	const options = stripeLicensesQueryOptions({
		userId: "alice",
		fetchFn: fetch,
	});
	try {
		rpc.licensesFn.mockRejectedValueOnce(new Error("Provider unavailable."));
		expect((await client.fetchQuery(options))._tag).toBe("Failure");
		expect((await client.fetchQuery(options))._tag).toBe("Success");
		await client.fetchQuery(options);
		expect(rpc.licensesFn).toHaveBeenCalledTimes(2);
		vi.setSystemTime(Date.now() + 31_000);
		await client.fetchQuery(options);
		expect(rpc.licensesFn).toHaveBeenCalledTimes(3);
	} finally {
		await client.cancelQueries();
		client.clear();
		vi.useRealTimers();
	}
});
