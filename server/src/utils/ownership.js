export function ownedBy(userId, filters = {}) {
  return { ...filters, userId };
}
