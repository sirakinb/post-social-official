// YouTube permissions beyond posting and post stats, in a file of their own so the inbox and
// the worker can name them without loading every platform's sign-in code.
//
// One permission lets Post Social manage the channel: read, answer, hide and remove comments,
// add videos to playlists, and change or delete a video after it is posted.
export const YOUTUBE_MANAGE_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";

export const canManageYouTube = (scopes: string[] | null | undefined) => (scopes ?? []).includes(YOUTUBE_MANAGE_SCOPE);
