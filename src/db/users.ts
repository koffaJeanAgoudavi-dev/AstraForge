import { db, getMemoryStore, isUsingMemoryFallback, markPostgresUnavailable } from './index.ts';
import { users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string) {
  if (!isUsingMemoryFallback() && db) {
    try {
      const result = await db
        .insert(users)
        .values({
          uid,
          email,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email,
          },
        })
        .returning();

      return result[0];
    } catch (error) {
      markPostgresUnavailable(error);
    }
  }

  const store = getMemoryStore();
  const existing = store.users.get(uid);
  if (existing) {
    existing.email = email;
    return existing;
  }

  const created = {
    id: store.counters.userId++,
    uid,
    email,
    createdAt: new Date(),
  };
  store.users.set(uid, created);
  return created;
}
