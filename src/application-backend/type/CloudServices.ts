import type { CloudBackend } from "~/application-backend/service/CloudBackend";
import type { AuthMail } from "~/authentication-mail/service/AuthMail";
import type { UserDataCdn } from "~/user-data/service/UserDataCdn";
import type { UserDataFileSigner } from "~/user-data/service/UserDataFileSigner";

export type CloudServices = CloudBackend | AuthMail | UserDataCdn | UserDataFileSigner;
