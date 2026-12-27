import { createContext, useContext } from "react";
import type { Profile } from "../shared/model.ts";

interface ProfileValue {
  profile: Profile;
  reload: () => Promise<void>;
}

export const ProfileContext = createContext<ProfileValue | null>(null);

export function useProfile(): ProfileValue {
  const value = useContext(ProfileContext);
  if (!value) throw new Error("There is no signed-in user");
  return value;
}
