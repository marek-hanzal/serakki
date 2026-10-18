import { paymentFn, sessionFn } from "../createStripeEntitlementSourceFx.test/fixture";
import { createFixtureFn } from "../readStripeEntitlementsFx.batch.test/fixture";

/** Real list limits for purchases/Products; one dispute per page exposes charge binding and continuation. */
export const createDisputeFixtureFn = (
	statuses: readonly string[],
	purchases = statuses.length,
) => {
	const fixture = createFixtureFn({
		purchases,
		products: purchases,
	});
	const disputes = new Map<
		string,
		{
			id: string;
			object: string;
			charge: string;
			status: string;
		}[]
	>();
	for (const [index, status] of statuses.entries()) {
		fixture.sessions[index] = sessionFn(`cs_${index}`, {
			payment_status: "paid",
			amount_total: 2000,
			payment_intent: paymentFn(`pi_${index}`, {
				disputed: true,
			}),
		});
		const charge = `ch_pi_${index}`;
		disputes.set(charge, [
			{
				id: `du_${index}`,
				object: "dispute",
				charge,
				status,
			},
		]);
	}
	const fetchFn: typeof fetch = async (input, init) => {
		const request = new Request(input, init);
		const url = new URL(request.url);
		if (url.pathname !== "/v1/disputes") return fixture.fetchFn(request);
		fixture.requests.push(request);
		const values = disputes.get(url.searchParams.get("charge") ?? "") ?? [];
		const cursor = url.searchParams.get("starting_after");
		const start = cursor === null ? 0 : values.findIndex((value) => value.id === cursor) + 1;
		return Response.json({
			object: "list",
			data: values.slice(start, start + 1),
			has_more: start + 1 < values.length,
		});
	};
	return {
		...fixture,
		disputes,
		fetchFn,
	};
};
