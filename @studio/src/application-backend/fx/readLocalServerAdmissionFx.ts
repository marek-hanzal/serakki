import { Effect } from "effect";
import { type LocalServerAdmission } from "~studio/application-backend/service/LocalServerAdmission";
import { LocalServerAdmissionKey } from "~studio/application-backend/constant/LocalServerAdmissionKey";
export const readLocalServerAdmissionFx = Effect.sync((): LocalServerAdmission | undefined =>
	Reflect.get(globalThis, LocalServerAdmissionKey),
);
