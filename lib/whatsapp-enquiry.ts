import { quickContact } from './site'
import type { ContactInput } from './validation/contact'

/** The enquiry as a WhatsApp message: a greeting, then each detail the visitor gave, then their project in full. */
export function enquiryMessage(data: ContactInput): string {
  const details: [string, string][] = [
    ['Name', data.name],
    ['Email', data.email],
    ['Phone', data.phone],
    ['Company', data.company],
    ['Service', data.service],
    ['Budget', data.budget],
  ]
  return [
    "Hello ONE SUN ONE MOON, I'd like to talk about a project.",
    '',
    ...details.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`),
    '',
    'About the project:',
    data.message,
  ].join('\n')
}

/** Opens a chat with the business's WhatsApp number, the enquiry already typed in and ready to send. */
export function enquiryWhatsAppUrl(data: ContactInput): string {
  return `${quickContact.whatsapp.href}?text=${encodeURIComponent(enquiryMessage(data))}`
}
