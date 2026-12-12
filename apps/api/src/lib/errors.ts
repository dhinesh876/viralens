export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error') {
    super(message);
  }
}
/** Errors whose message is safe and useful to show to the user (shown on failed documents). */
export class UserError extends Error {}
