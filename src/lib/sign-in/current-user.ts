// Who is signed in, for Server Components, Server Actions and Route Handlers.
import { cache } from "react";
import { ownCurrentUser } from "@/lib/sign-in/ours";

export type CurrentUser = { id: string; email: string; profile?: { name?: string; avatar_url?: string } | null };

// This asks the API, so the answer is remembered for the length of one page render: a layout
// and its page share it.
export const currentUser = cache(async (): Promise<CurrentUser | null> => {
  const user = await ownCurrentUser();
  return user ? { id: user.id, email: user.email, profile: { name: user.name ?? undefined, avatar_url: user.image ?? undefined } } : null;
});
