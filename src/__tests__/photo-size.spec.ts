import { describe, expect, it } from 'vitest'

import { largePhotoUrl } from '@/domain/photoSize'

describe('large photo address', () => {
  it('asks Google for a larger copy of a contact photo', () => {
    expect(largePhotoUrl('https://lh3.googleusercontent.com/a/abc=s100')).toBe(
      'https://lh3.googleusercontent.com/a/abc=s1200',
    )
  })

  it('keeps contact photos, which Google serves at one size only', () => {
    const contact = 'https://lh3.googleusercontent.com/contacts/AG6tpz=s100'
    expect(largePhotoUrl(contact)).toBe(contact)
  })

  it('leaves other photos as they are', () => {
    expect(largePhotoUrl('data:image/jpeg;base64,xyz=s100')).toBe('data:image/jpeg;base64,xyz=s100')
    expect(largePhotoUrl('https://example.com/me.jpg')).toBe('https://example.com/me.jpg')
  })
})
