// The attachment API returns files oldest first. Keep PDFs and ordinary
// attachments out of avatars, and fall back to initials without a signed URL.
export const PROFILE_PHOTO_NAMES = {
  edu_admission: 'foto-calon-peserta.jpg',
  bb_record: 'foto-peserta.jpg',
  edu_instructor: 'foto-pengajar.jpg',
};

export function currentProfilePhoto(items, entity) {
  const name = PROFILE_PHOTO_NAMES[entity];
  if (!name || !Array.isArray(items)) return null;
  return items.findLast((item) => item.name === name && item.mime === 'image/jpeg' && item.url)?.url || null;
}
