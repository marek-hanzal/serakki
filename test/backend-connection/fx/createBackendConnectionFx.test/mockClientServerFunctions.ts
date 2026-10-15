import { vi } from "vitest";
const state = vi.hoisted(() => ({
	baseUrl: "https://data.serakki.test/api",
}));
export const setClientTestBaseUrlFn = (baseUrl: string) => {
	state.baseUrl = baseUrl;
};
vi.mock("~/application-backend/serverfn/ClientServerFns", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("~/application-backend/serverfn/ClientServerFns")>();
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
		clientCloseFn: async ({ fetch: fetchFn }: { readonly fetch?: typeof fetch }) => {
			if (fetchFn === undefined) return actual.clientCloseFn();
			await fetchFn(`${state.baseUrl}/client/close`, {
				method: "POST",
			});
		},
	};
});
