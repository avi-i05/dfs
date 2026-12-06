export function safeUser(user) {
  if (!user) return null;
  return { id: user.id, email: user.email, displayName: user.displayName, createdAt: user.createdAt, isAdmin: Boolean(user.isAdmin) };
}

export function safeFile(file) {
  return { id: file.id, name: file.name, size: file.size, type: file.type, uploadedAt: file.uploadedAt, folderId: file.folderId ?? null };
}
