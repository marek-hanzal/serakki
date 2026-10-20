import { expect, it, vi } from "vitest";
import { readConfiguredOfferFn } from "~/stripe/fn/readConfiguredOfferFn";
import { readConfiguredProductStageFn } from "~/stripe/fn/readConfiguredProductStageFn";
const authored = vi.hoisted(() => {
	const paid = {
		name: "Configured game",
		stage: "development",
		active: true,
		prices: {
			eur: 1003,
			usd: 1705,
		},
		discounts: {
			unused: {
				name: "Unused offer",
				percent: 75,
			},
			launch: {
				name: "Launch offer",
				percent: 25,
			},
		},
		discount: "launch",
	};
	return {
		products: {
			paid,
			regular: {
				...paid,
				discount: null,
			},
			archived: {
				...paid,
				active: false,
			},
			unpriced: {
				...paid,
				prices: {},
				discount: null,
			},
			free: {
				...paid,
				prices: {
					eur: 0,
					usd: 0,
				},
				discount: null,
			},
		},
	};
});

vi.mock("../../../infra/stripe.json", () => ({
	default: authored,
}));

it("presents the selected named discount in EUR with the same cent rounding as Checkout", () => {
	expect(readConfiguredOfferFn("paid")).toEqual({
		license: "paid",
		name: "Configured game",
		stage: "development",
		currency: "eur",
		regular: 1003,
		amount: 752,
		discount: {
			name: "Launch offer",
			percent: 25,
		},
	});
	expect(readConfiguredOfferFn("paid", "usd")).toMatchObject({
		currency: "usd",
		regular: 1705,
		amount: 1279,
	});
});

it("stops displaying an unused discount when the authored selector chooses regular pricing", () => {
	expect(readConfiguredOfferFn("regular")).toMatchObject({
		regular: 1003,
		amount: 1003,
		discount: null,
	});
});

it("preserves an unpriced Product's release stage without turning it, an absent or an inactive offer into a free offer", () => {
	expect(readConfiguredOfferFn("missing")).toBeUndefined();
	expect(readConfiguredOfferFn("archived")).toBeUndefined();
	expect(readConfiguredOfferFn("unpriced")).toBeUndefined();
	expect(readConfiguredProductStageFn("unpriced")).toBe("development");
	expect(readConfiguredProductStageFn("missing")).toBeUndefined();
	expect(readConfiguredProductStageFn("archived")).toBeUndefined();
	expect(readConfiguredOfferFn("free")).toMatchObject({
		regular: 0,
		amount: 0,
		discount: null,
	});
});

it.each([
	"removed",
	"constructor",
])("rejects the undefined discount selector %s", async (selector) => {
	vi.resetModules();
	vi.doMock("../../../infra/stripe.json", () => ({
		default: {
			products: {
				paid: {
					...authored.products.paid,
					discount: selector,
				},
			},
		},
	}));
	try {
		await expect(import("~/stripe/config/configuredOfferDefinitions")).rejects.toThrow(
			"A configured discount must select a named discount on a priced offer.",
		);
	} finally {
		vi.doUnmock("../../../infra/stripe.json");
		vi.resetModules();
	}
});
