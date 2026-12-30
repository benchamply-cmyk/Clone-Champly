/** Erreur dont le message est destiné à l'appelant. */
export class BrainError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
