/**
 * Google profile photos (`…=s100`) serve a larger copy when asked for one.
 * Contact photos (`/contacts/…`) do not: they only exist at the size Google
 * handed out. Other photos (cropped ones stored in Kindy) stay as they are.
 */
export function largePhotoUrl(ref: string, size = 1200): string {
  if (!/^https:\/\/lh\d\.googleusercontent\.com\//.test(ref)) return ref
  if (/^https:\/\/lh\d\.googleusercontent\.com\/contacts\//.test(ref)) return ref
  return /=s\d+(-c)?$/.test(ref) ? ref.replace(/=s\d+(-c)?$/, `=s${size}`) : ref
}
