import { outputJobConfigFn } from "~test/production-job/support/jobTestConfig";

const output = 14;

/** An input-free forge line that drops one output Item after 200 ms. */
export const createTickFailureTestConfig = () =>
	outputJobConfigFn({
		items: [
			{
				uid: output,
			},
		],
		line: {
			runtimeMs: 200,
			outcome: {
				type: "sequence",
				outcome: [
					{
						subject: "item",
						type: "item",
						itemUid: output,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
					},
				],
			},
		},
	});
