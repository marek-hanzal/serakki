import { Effect } from "effect";
import { LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { LocalBackendKey } from "~studio/application-backend/constant/LocalBackendKey";
export const readLocalBackendFx = Effect.sync((): LocalBackend | undefined =>
	Reflect.get(globalThis, LocalBackendKey),
);
