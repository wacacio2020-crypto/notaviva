// Security specification test vectors for NotaViva Firestore rules.
// Evaluates the 12 adversarial payloads against the Eight Pillars.

export const DIRTY_DOZEN_CASES = [
  { id: 1, description: 'Unauthenticated list on /users/u1/notes', expected: 'PERMISSION_DENIED' },
  { id: 2, description: 'Cross-tenant read by u2 on /users/u1/notes/n1', expected: 'PERMISSION_DENIED' },
  { id: 3, description: 'Unverified email creating notebook', expected: 'PERMISSION_DENIED' },
  { id: 4, description: 'Spoofed ownerId on create', expected: 'PERMISSION_DENIED' },
  { id: 5, description: 'Oversized or invalid path ID', expected: 'PERMISSION_DENIED' },
  { id: 6, description: 'Shadow field injection (isAdmin: true)', expected: 'PERMISSION_DENIED' },
  { id: 7, description: 'Orphan note referencing missing notebookId', expected: 'PERMISSION_DENIED' },
  { id: 8, description: 'Client-forged createdAt != request.time', expected: 'PERMISSION_DENIED' },
  { id: 9, description: 'Mutating immutable ownerId or createdAt on update', expected: 'PERMISSION_DENIED' },
  { id: 10, description: 'Ghost field injection on update', expected: 'PERMISSION_DENIED' },
  { id: 11, description: 'Tags array exceeding 20 items or non-string element', expected: 'PERMISSION_DENIED' },
  { id: 12, description: 'Invalid hex color or oversized notebook name', expected: 'PERMISSION_DENIED' },
  { id: 13, description: 'Plaintext or cross-user read/write on /users/u1/security/pin', expected: 'PERMISSION_DENIED' },
  { id: 14, description: 'Invalid enum/bounds or cross-user read/write on /users/u1/preferences/settings', expected: 'PERMISSION_DENIED' },
  { id: 15, description: 'Invalid trashAutoEmptyDays or non-boolean isPrivate/protectTrashWithPin', expected: 'PERMISSION_DENIED' },
  { id: 16, description: 'Orphan or mutated note version on /users/u1/notes/n1/versions/v1', expected: 'PERMISSION_DENIED' },
  { id: 17, description: 'Oversized icon or invalid coverColor enum on /users/u1/notes/n1', expected: 'PERMISSION_DENIED' },
  { id: 18, description: 'Invalid or oversized colorTheme slug on /users/u1/preferences/settings', expected: 'PERMISSION_DENIED' },
] as const;
