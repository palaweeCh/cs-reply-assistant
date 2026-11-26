/**
 * Order scoping, the rule that must never break: a search sees shared chunks plus the chosen
 * order's chunks only, and a general question (orderId null) sees shared chunks only. Another
 * shopper's order never reaches a reply. Every retrieval query embeds SCOPE_CONDITION and binds
 * scopeParam() as its first parameter.
 */
export interface SearchScope {
  orderId: string | null;
}

/** SQL condition over the `chunks` row aliased `c`; `$1` must be the scope parameter. */
export const SCOPE_CONDITION = "(c.order_id IS NULL OR c.order_id = $1::text)";

/**
 * SQL condition over the `documents` row aliased `d`: order sections are never searched. The
 * answer service injects the chosen order's sections in full, and a general question must not see
 * any, so they would only take result slots. They stay indexed for admin browsing.
 */
export const SEARCHABLE_SOURCE_CONDITION = "d.source_type <> 'order'";

/** The value bound to `$1`. NULL makes `c.order_id = $1` never true, leaving shared chunks only. */
export function scopeParam(scope: SearchScope): string | null {
  return scope.orderId;
}
