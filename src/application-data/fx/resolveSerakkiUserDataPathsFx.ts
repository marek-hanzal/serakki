import { userInfo } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Effect } from "effect";

import { createSerakkiUserDataPathsFn } from "~/application-data/fn/createSerakkiUserDataPathsFn";

interface Props {
	readonly argv?: readonly string[];
	readonly steam?: {
		readonly appId: number;
		readonly userId: string;
		/** Windows injects Electron's redirected roaming AppData location. */
		readonly dataHome?: string;
	};
}

/** Selects one complete storage tree before any application data is opened. */
export const resolveSerakkiUserDataPathsFx = Effect.fn("resolveSerakkiUserDataPathsFx")(
	({ argv, steam }: Props = {}) =>
		Effect.try({
			try: () => {
				const args = argv ?? process.argv.slice(1);
				const { values } = parseArgs({
					args: [
						...args,
					],
					options: {
						steam: {
							type: "boolean",
						},
						data: {
							type: "string",
							multiple: true,
						},
					},
					strict: false,
					allowPositionals: true,
				});
				if (values.data !== undefined) {
					const [data] = values.data;
					if (
						values.data.length !== 1 ||
						typeof data !== "string" ||
						data.trim().length === 0
					)
						throw new Error("Supply --data once with a non-empty user data directory.");
					return createSerakkiUserDataPathsFn(resolve(data));
				}
				if (values.steam) {
					if (steam === undefined)
						throw new Error(
							"Steam user data requires an available Steam account. Start Steam and retry, or launch without --steam for local data.",
						);
					if (
						!Number.isSafeInteger(steam.appId) ||
						steam.appId <= 0 ||
						!/^[1-9][0-9]{0,19}$/u.test(steam.userId) ||
						BigInt(steam.userId) > 0xffffffffffffffffn
					)
						throw new Error(
							"Invalid Steam application or user identity for data storage.",
						);
					return createSerakkiUserDataPathsFn(
						join(
							steam.dataHome ?? userInfo().homedir,
							`.serakki-steam-${steam.appId}-${steam.userId}`,
						),
					);
				}
				return createSerakkiUserDataPathsFn(join(userInfo().homedir, ".serakki"));
			},
			catch: (cause) => cause,
		}),
);
