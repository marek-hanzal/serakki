import { vi } from "vitest";
const state = vi.hoisted(() => ({
	baseUrl: "https://data.serakki.test/api",
}));
export const setClientTestBaseUrlFn = (baseUrl: string) => {
	state.baseUrl = baseUrl;
};
vi.mock("~studio/application-backend/serverfn/clientOpenFn", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("~studio/application-backend/serverfn/clientOpenFn")>();
	return {
		clientOpenFn: async ({
			fetch: fetchFn,
			signal,
		}: {
			readonly fetch?: typeof fetch;
			readonly signal?: AbortSignal;
		}) => {
			if (fetchFn === undefined) return actual.clientOpenFn();
			const response = await fetchFn(`${state.baseUrl}/client/open`, {
				method: "POST",
				signal,
			});
			if (!response.ok) throw new Error("The backend session could not be opened.");
		},
	};
});

vi.mock("~studio/application-backend/serverfn/clientCloseFn", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("~studio/application-backend/serverfn/clientCloseFn")>();
	return {
		clientCloseFn: async ({ fetch: fetchFn }: { readonly fetch?: typeof fetch }) => {
			if (fetchFn === undefined) return actual.clientCloseFn();
			// Start prepares the POST body asynchronously before invoking the supplied fetch.
			await Promise.resolve();
			await fetchFn(`${state.baseUrl}/client/close`, {
				method: "POST",
			});
		},
	};
});
