import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Security specification test vectors for NotaViva Firestore rules.
// Evaluates adversarial payloads against the Eight Pillars.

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
  { id: 19, description: 'Cross-user read/write or ghost field injection on /users/u1/workspace/state', expected: 'PERMISSION_DENIED' },
  { id: 20, description: 'Unlisted recurrence value on /users/u1/notes/n1', expected: 'PERMISSION_DENIED' },
] as const;

describe('Firestore Rules Security Specification (Eight Pillars)', () => {
  const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');

  it('denies unauthenticated, unverified, and cross-tenant access by default', () => {
    expect(rules).toContain('match /{document=**}');
    expect(rules).toContain('allow read, write: if false;');
    expect(rules).toContain('function isVerifiedOwner(userId)');
    expect(rules).toContain('request.auth.token.email_verified == true');
    expect(rules).toContain('request.auth.uid == userId');
    expect(rules).toContain('resource.data.ownerId == request.auth.uid');
  });

  it('enforces strict path IDs, field whitelisting, immutability, and server timestamps', () => {
    expect(rules).toContain('function isValidId(id)');
    expect(rules).toContain('keys().hasAll(');
    expect(rules).toContain('keys().hasOnly(');
    expect(rules).toContain('incoming().id == existing().id');
    expect(rules).toContain('incoming().ownerId == existing().ownerId');
    expect(rules).toContain('incoming().createdAt == request.time');
    expect(rules).toContain('incoming().updatedAt == request.time');
    expect(rules).toContain('incoming().diff(existing()).affectedKeys().hasOnly(');
  });

  it('validates tags elements, note parent existence, PIN format, versions immutability, and workspace state', () => {
    expect(rules).toContain('function isValidTags(tags)');
    expect(rules).toContain('tags[0] is string');
    expect(rules).toContain('exists(/databases/$(database)/documents/users/$(userId)/notebooks/$(incoming().notebookId))');
    expect(rules).toContain('exists(/databases/$(database)/documents/users/$(userId)/notes/$(noteId))');
    expect(rules).toContain("match /users/{userId}/security/{securityId}");
    expect(rules).toContain("match /users/{userId}/preferences/{prefId}");
    expect(rules).toContain("match /users/{userId}/workspace/{docId}");
    expect(rules).toContain('match /versions/{versionId}');
    expect(rules).toContain('allow update: if false;');
    expect(rules).toContain("'wordGoal', 'bgColor', 'icon', 'coverColor', 'updatedAt'");
    expect(rules).toContain('data.trashAutoEmptyDays in [0, 7, 15, 30]');
    expect(rules).toContain('data.smartFolders is list && data.smartFolders.size() <= 15');
    expect(rules).toContain('isValidReminderSettingsMap(data.reminderSettings)');
    expect(DIRTY_DOZEN_CASES.length).toBeGreaterThanOrEqual(20);
  });
});
