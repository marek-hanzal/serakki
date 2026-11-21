import { Effect } from "effect";
import { type LocalServerAdmission } from "~studio/server/service/LocalServerAdmission";
import { LocalServerAdmissionKey } from "~studio/server/constant/LocalServerAdmissionKey";
export const readLocalServerAdmissionFx = Effect.sync((): LocalServerAdmission | undefined =>
	Reflect.get(globalThis, LocalServerAdmissionKey),
);
