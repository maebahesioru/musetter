import { Plus } from "lucide-react";
import Link from "next/link";

import { Avatar } from "@/components/base";
import { useI18n } from "@/lib/context/I18nContext";
import {
  emergencyRevokeViewToken,
  switchViewAccount,
  type KeptViewAccount,
} from "@/lib/viewAccount";

export const Kept = ({
  a,
  c,
  avatar,
  before,
}: {
  a: KeptViewAccount;
  c: string;
  avatar: string;
  before?: () => void;
}) => {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={() => {
        before?.();
        switchViewAccount(a.userId);
      }}
      className={"w-full px-4 py-3 flex items-center gap-3 hover:bg-secondary/50 " + c}
    >
      <Avatar src={a.avatarUrl} alt={a.displayName} c={avatar} />
      <div className="flex-1 min-w-0">
        <p className="font-bold truncate">{a.displayName}</p>
        <p className="text-sm text-muted-foreground truncate">
          {t("nav.switchTo", { username: a.username })}
        </p>
      </div>
    </button>
  );
};
export const TokenActivity = ({ c, before }: { c: string; before?: () => void }) => {
  const { t } = useI18n();
  return (
    <Link
      href="/token-activity"
      onClick={() => before?.()}
      className={"block w-full text-left font-bold " + c}
    >
      {t("nav.tokenActivity")}
    </Link>
  );
};
export const EmergencyRevoke = ({
  username,
  c,
  before,
}: {
  username: string;
  c: string;
  before?: () => void;
}) => {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={async () => {
        if (!confirm(t("nav.emergencyRevokeConfirm", { username }))) return;
        before?.();
        if (await emergencyRevokeViewToken()) window.location.href = "/";
        else alert(t("nav.emergencyRevokeFailed"));
      }}
      className={"w-full text-left font-bold text-destructive " + c}
    >
      {t("nav.emergencyRevoke")}
    </button>
  );
};
export const AddLogin = ({
  c,
  size,
  onClick,
}: {
  c: string;
  size: string;
  onClick: () => void;
}) => {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      className={"w-full px-4 py-3 flex items-center gap-3 hover:bg-secondary/50" + c}
    >
      <div
        className={
          size +
          " rounded-full border-2 border-dashed border-muted-foreground flex items-center justify-center"
        }
      >
        <Plus className="h-5 w-5 text-muted-foreground" />
      </div>
      <span className="font-bold">{t("nav.addViewLogin")}</span>
    </button>
  );
};
