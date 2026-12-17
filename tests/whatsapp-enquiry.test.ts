import { describe, expect, it } from 'vitest'
import { enquiryMessage, enquiryWhatsAppUrl } from '@/lib/whatsapp-enquiry'

const enquiry = {
  name: 'Asha Kumar',
  email: 'asha@example.com',
  phone: '+91 98765 43210',
  company: 'Example Co',
  service: 'Website Design & Development',
  budget: 'Not sure yet',
  message: 'We need a new website for our cafe.\nWith a menu page & bookings.',
}

describe('WhatsApp enquiry', () => {
  it('lists every detail given, then the project in full', () => {
    expect(enquiryMessage(enquiry)).toBe(
      [
        "Hello ONE SUN ONE MOON, I'd like to talk about a project.",
        '',
        'Name: Asha Kumar',
        'Email: asha@example.com',
        'Phone: +91 98765 43210',
        'Company: Example Co',
        'Service: Website Design & Development',
        'Budget: Not sure yet',
        '',
        'About the project:',
        'We need a new website for our cafe.\nWith a menu page & bookings.',
      ].join('\n'),
    )
  })

  it('leaves out optional details that were not given', () => {
    const message = enquiryMessage({ ...enquiry, phone: '', company: '', budget: '' })
    expect(message).not.toMatch(/Phone:|Company:|Budget:/)
    expect(message).toContain('Name: Asha Kumar')
  })

  it("opens a chat with the business's WhatsApp number, the message encoded safely", () => {
    const url = new URL(enquiryWhatsAppUrl(enquiry))
    expect(`${url.origin}${url.pathname}`).toBe('https://wa.me/919787304869')
    expect(url.searchParams.get('text')).toBe(enquiryMessage(enquiry))
  })
})
