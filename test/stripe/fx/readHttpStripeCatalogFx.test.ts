import { expect, it } from "@effect/vitest";
import { Effect, Exit } from "effect";
import { vi } from "vitest";
import { readHttpStripeCatalogFx } from "~/stripe/fx/readHttpStripeCatalogFx";

it.effect("reads only public product DTOs from the static asset origin without credentials", () =>
	Effect.gen(function* () {
		const product = {
			id: "product",
			license: "license",
			stage: "development",
			name: "Offer",
			prices: [
				{
					id: "price_eur",
					currency: "eur",
					amount: 0,
				},
				{
					id: "price_usd",
					currency: "usd",
					amount: 0,
				},
			],
			discount: null,
			kind: "application",
			pack: "game",
			type: "premium",
		};
		const fetchFn = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(
				Response.json([
					product,
				]),
			)
			.mockResolvedValueOnce(
				Response.json([
					{
						...product,
						customer: "private",
					},
				]),
			)
			.mockResolvedValueOnce(
				new Response("Unavailable", {
					status: 503,
				}),
			);
		expect(yield* readHttpStripeCatalogFx(fetchFn)).toEqual([
			product,
		]);
		expect(fetchFn.mock.calls[0]?.[0]).toBe("/catalog/stripe.json");
		expect(fetchFn.mock.calls[0]?.[1]?.credentials).toBe("omit");
		expect(Exit.isFailure(yield* readHttpStripeCatalogFx(fetchFn).pipe(Effect.exit))).toBe(
			true,
		);
		expect(Exit.isFailure(yield* readHttpStripeCatalogFx(fetchFn).pipe(Effect.exit))).toBe(
			true,
		);
	}),
);

it.effect(
	"uses the deployed catalogue URL while local preview serves its own application assets",
	() =>
		Effect.gen(function* () {
			vi.stubEnv(
				"VITE_SERAKKI_STRIPE_CATALOG_URL",
				"https://cdn.example.test/catalog/stripe.json",
			);
			const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(Response.json([]));
			expect(yield* readHttpStripeCatalogFx(fetchFn)).toEqual([]);
			expect(fetchFn.mock.calls[0]?.[0]).toBe("https://cdn.example.test/catalog/stripe.json");
			expect(fetchFn.mock.calls[0]?.[1]?.credentials).toBe("omit");
		}),
);
