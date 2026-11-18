import { Effect } from "effect";
import { LocalBackend } from "~/application-backend/service/LocalBackend";
import { LocalBackendKey } from "~/application-backend/constant/LocalBackendKey";
export const readLocalBackendFx = Effect.sync((): LocalBackend | undefined =>
	Reflect.get(globalThis, LocalBackendKey),
);
