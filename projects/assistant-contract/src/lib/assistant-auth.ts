/** Authentication related information the host shares with the assistant. */
export interface AssistantHostAuth {
  /** Non secret hints, so the assistant can sign in the same user and verify it got the same `sub`. */
  user: { sub: string; loginHint: string; name?: string } | null;
  /**
   * Host access token, only ever set in web component mode (same JS realm anyway).
   * The launcher strips it before anything is posted into an iframe.
   */
  accessToken?: string;
}
