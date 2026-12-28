import { FolderGit2Icon, LogOutIcon, SettingsIcon } from "lucide-react";
import type { Profile } from "../shared/model.ts";
import { api } from "./api.ts";
import { ErrorText, Link } from "./components.tsx";
import { Avatar, AvatarFallback, AvatarImage } from "./components/ui/avatar.tsx";
import { Button } from "./components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./components/ui/dropdown-menu.tsx";
import { useAction } from "./hooks.ts";
import { initials } from "./labels.ts";
import { useUploads } from "./uploads.ts";

const SOURCE = "https://github.com/sebdanielsson/perdiem";

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
      <img src="/icon.svg" alt="" className="size-7" />
      perdiem
    </span>
  );
}

export function Header({ profile }: { profile: Profile | undefined }) {
  const { busy, error, run } = useAction();
  return (
    <>
      <header className="flex items-center justify-between py-4">
        <Link href="/">
          <Logo />
        </Link>
        {profile && (
          <AccountMenu
            profile={profile}
            busy={busy}
            onSignOut={() => run(async () => api.signOut().then(() => window.location.assign("/")))}
          />
        )}
      </header>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

function AccountMenu({
  profile,
  busy,
  onSignOut,
}: {
  profile: Profile;
  busy: boolean;
  onSignOut: () => void;
}) {
  const uploading = useUploads().active > 0;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="lg" className="-mr-2.5" />}>
        {profile.firstName}
        <Avatar size="sm">
          {profile.hasPicture && <AvatarImage src="/api/picture" alt="" />}
          <AvatarFallback
            aria-hidden="true"
            className="group-data-[size=sm]/avatar:text-[0.625rem]"
          >
            {initials(profile.name)}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{profile.name}</DropdownMenuLabel>
          <DropdownMenuItem render={<Link href="/settings" />}>
            <SettingsIcon />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem render={<a href={SOURCE} target="_blank" rel="noreferrer" />}>
            <FolderGit2Icon />
            GitHub project
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {/* Without the session, the receipts that are still on their way would be refused. */}
        <DropdownMenuItem disabled={busy || uploading} onSelect={onSignOut}>
          <LogOutIcon />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
