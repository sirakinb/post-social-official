// The signed-in person and the workspace they are looking at, for /beta pages. Reads and
// changes go through our API (`callServer`), which applies the same rules as the REST API and MCP.
import { cache } from "react";
import { redirect } from "next/navigation";
import { browserReferral } from "@/lib/affiliate-referral";
import { sessionToken, signedOutPath } from "@/lib/sign-in/session";
import type { AppFrame, MyWorkspace } from "../../../backend/lib/api/pages";
import { currentUser } from "@/lib/sign-in/current-user";

export type Workspace = { id: string; name: string; slug: string; role: string };
export type Viewer = { id: string; email: string; name: string; avatarUrl: string | null };

// Every /beta page starts here: the person (or a redirect to sign in) and their workspace.
export async function loadViewer(path: string, slug?: string) {
  const user = await currentUser();
  if (!user) redirect(await signedOutPath(path));
  const memberships: Workspace[] = await withFirstWorkspace(myWorkspaces);
  const workspace = memberships.find((m) => m.slug === slug) ?? memberships[0] ?? null;
  const profile = (user as { profile?: { name?: string; avatar_url?: string } | null }).profile;
  const viewer: Viewer = { id: user.id, email: user.email, name: profile?.name || user.email.split("@")[0], avatarUrl: profile?.avatar_url ?? null };
  return { viewer, workspace, workspaces: memberships };
}

// The person's workspaces, never empty for want of asking: someone who just signed up has
// none yet, so theirs is created (Free plan) and the list is read again. Used wherever a
// signed-in person can land first: the app, and the screen an AI app sends them to.
export async function withFirstWorkspace<T>(read: () => Promise<T[]>): Promise<T[]> {
  const found = await read();
  // The affiliate referral their browser holds, if any, is saved with the new workspace, so
  // the affiliate is still credited when the card is added later or on another device.
  if (found.length || !(await callServer<{ workspace_id: string }>("provision_workspace", { referral: await browserReferral() }))) return found;
  return read();
}

// Calls an action on the `api` function with the person's session (key management,
// connected apps, usage, stats, media links). Returns null on any failure.
export async function callServer<T>(action: string, body: Record<string, unknown>): Promise<T | null> {
  return (await callServerResult<T>(action, body)).data;
}

// The same call, with the reason when it fails, for pages that show it.
export async function callServerResult<T>(action: string, body: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  const base = process.env.API_BASE_URL;
  const token = await sessionToken();
  if (!base || !token) return { data: null, error: !base ? "The app isn't set up to reach the server." : "You're signed out. Sign in again." };
  const response = await fetch(`${base}/keys`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...body }),
    cache: "no-store",
  }).catch(() => null);
  if (!response) return { data: null, error: "The server didn't answer." };
  const json = (await response.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!response.ok) return { data: null, error: json?.error?.message ?? `The server answered ${response.status}.` };
  return { data: json, error: null };
}

// The signed-in person's workspaces, through the API.
export async function myWorkspaces(): Promise<MyWorkspace[]> {
  return (await callServer<{ workspaces: MyWorkspace[] }>("my_workspaces", {}))?.workspaces ?? [];
}

// What surrounds every page (plan, posts this month, getting-started steps), through the
// API. Asked once per page render, however many places show a piece of it.
export const loadFrame = cache((workspaceId: string) => callServer<AppFrame>("app_frame", { workspace_id: workspaceId }));
