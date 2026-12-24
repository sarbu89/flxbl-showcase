/** Client state for the rate-limited Send demo event action. */
export type SendState =
  | { status: 'idle' }
  | { status: 'sending' }
  | { status: 'queued'; reference: string; orderId: string | null }
  | { status: 'delivered'; reference: string; eventId: string }
  | { status: 'rate_limited'; message: string; scope: string | null; retryUntil: number; retryAfter: number }
  | { status: 'timeout'; reference: string }
  | { status: 'error'; message: string };
