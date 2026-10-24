import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { PlatformIdentityError } from "../error/PlatformIdentityError";
import { PlatformIdentitySchema } from "../schema/PlatformIdentitySchema";
import type { PlatformIdentity } from "../service/PlatformIdentity";

export const createElectronPlatformIdentityFx = (
	getApiFn: () => SerakkiElectronApi.Api["platform"],
) =>
	Effect.succeed({
		readFx: Effect.tryPromise({
			try: async () => PlatformIdentitySchema.parse(await getApiFn().readFn()),
			catch: (cause) =>
				new PlatformIdentityError({
					cause,
				}),
		}),
	} satisfies PlatformIdentity);
