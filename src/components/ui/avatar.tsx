import { colorVar, initials } from "@/lib/colors";
import type { Member } from "@/lib/types";

export function Avatar({ member, size = 26 }: { member: Member; size?: number }) {
  return (
    <span
      title={member.full_name || member.email || undefined}
      style={{
        width: size,
        height: size,
        background: colorVar(member.avatar_color),
        fontSize: size * 0.4,
      }}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-medium text-white ring-2 ring-paper"
    >
      {initials(member.full_name, member.email)}
    </span>
  );
}
