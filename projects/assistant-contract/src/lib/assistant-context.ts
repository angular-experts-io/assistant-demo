/** Static information about the application that embeds the assistant. */
export interface AssistantHostInfo {
  name: string;
  version: string;
  origin: string;
  locale: string;
  environment: string;
}

/** Information about the currently active route of the host application. */
export interface AssistantRouteInfo {
  url: string;
  /** Route config path pattern, e.g. `customers/:id` */
  pattern: string;
  title?: string;
  params: Record<string, string>;
  queryParams: Record<string, string>;
  /** Feature identifier declared in the route `data.assistant.feature` */
  feature?: string;
}

/** Complete technical + business context the host passes to the assistant. */
export interface AssistantContext {
  host: AssistantHostInfo;
  route: AssistantRouteInfo;
  /** Feature / page specific data contributed by the currently active feature. */
  feature: Record<string, unknown>;
  /** Monotonic counter so the assistant can drop stale updates. */
  revision: number;
}
