'use client'

import Link from 'next/link'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { buttonClass } from '@/components/ui/Button'
import {
  budgetOptions,
  limits,
  serviceChoices,
  validateContact,
  type ContactErrors,
  type ContactField,
} from '@/lib/validation/contact'
import { enquiryWhatsAppUrl } from '@/lib/whatsapp-enquiry'
import styles from './ContactForm.module.css'

type Status =
  | { kind: 'idle' }
  /** The enquiry has been handed to WhatsApp; whatsappUrl reopens it if the app did not open. */
  | { kind: 'success'; whatsappUrl: string }
  | {
      kind: 'error'
      message: string
      /** Field errors take focus instead of the summary. */ fieldErrors?: boolean
    }

/**
 * The project enquiry form. Once the details pass their checks, sending opens a WhatsApp chat with ONE SUN ONE MOON
 * with the whole enquiry already written out, so the visitor only has to press send.
 */
export function ContactForm({ defaultService }: { defaultService?: string }) {
  const id = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const statusRef = useRef<HTMLDivElement>(null)
  const [errors, setErrors] = useState<ContactErrors>({})
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [messageLength, setMessageLength] = useState(0)

  const serviceRef = useRef<HTMLSelectElement>(null)

  useEffect(() => {
    // Pre-select the service when arriving from a "Enquire about …" link (?service=…).
    const requested = new URLSearchParams(window.location.search).get('service')
    if (requested && serviceRef.current && (serviceChoices as readonly string[]).includes(requested)) {
      serviceRef.current.value = requested
    }
  }, [])

  const fieldId = (name: ContactField) => `${id}-${name}`
  const errorId = (name: ContactField) => `${id}-${name}-error`
  const describe = (name: ContactField, hint?: string) =>
    [errors[name] ? errorId(name) : null, hint].filter(Boolean).join(' ') || undefined

  function focusFirstError(next: ContactErrors) {
    const first = (Object.keys(next) as ContactField[])[0]
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const raw = Object.fromEntries(new FormData(form)) as Record<string, string>

    const check = validateContact(raw)
    if (!check.ok) {
      setErrors(check.errors)
      setStatus({
        kind: 'error',
        message: 'Some details need another look — see the highlighted fields.',
        fieldErrors: true,
      })
      focusFirstError(check.errors)
      return
    }
    setErrors({})
    // Honeypot: real visitors never see or fill this field; a bot that does gets nowhere.
    if (raw.website) return

    const whatsappUrl = enquiryWhatsAppUrl(check.data)
    // Opened straight from the visitor's click, so browsers treat it as their own action rather than a popup.
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer')
    setStatus({ kind: 'success', whatsappUrl })
    form.reset()
    setMessageLength(0)
  }

  useEffect(() => {
    if (status.kind === 'success' || (status.kind === 'error' && !status.fieldErrors)) statusRef.current?.focus()
  }, [status])

  if (status.kind === 'success') {
    return (
      <div ref={statusRef} className={styles.success} role="status" tabIndex={-1}>
        <p className={`display ${styles.successTitle}`}>Almost there.</p>
        <p>
          Your enquiry is written out in WhatsApp, ready to go. Press send there and it comes straight to our team. If
          WhatsApp did not open, use the button below.
        </p>
        <div className={styles.successActions}>
          <a className={buttonClass('primary')} href={status.whatsappUrl} target="_blank" rel="noopener noreferrer">
            Open WhatsApp<span className="visually-hidden"> (opens in a new tab)</span>
          </a>
          <button type="button" className={buttonClass('secondary')} onClick={() => setStatus({ kind: 'idle' })}>
            Start a new enquiry
          </button>
        </div>
      </div>
    )
  }

  return (
    <form ref={formRef} className={styles.form} onSubmit={onSubmit} noValidate aria-describedby={`${id}-required`}>
      <p id={`${id}-required`} className={styles.required}>
        Fields marked <span aria-hidden="true">*</span>
        <span className="visually-hidden">with an asterisk</span> are required.
      </p>

      <div className={styles.row}>
        <Field
          label="Your name"
          name="name"
          required
          error={errors.name}
          id={fieldId('name')}
          errorId={errorId('name')}
        >
          <input
            id={fieldId('name')}
            name="name"
            type="text"
            autoComplete="name"
            maxLength={limits.name}
            required
            aria-invalid={Boolean(errors.name)}
            aria-describedby={describe('name')}
          />
        </Field>
        <Field
          label="Business email"
          name="email"
          required
          error={errors.email}
          id={fieldId('email')}
          errorId={errorId('email')}
        >
          <input
            id={fieldId('email')}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={limits.email}
            required
            aria-invalid={Boolean(errors.email)}
            aria-describedby={describe('email')}
          />
        </Field>
      </div>

      <div className={styles.row}>
        <Field
          label="Phone"
          name="phone"
          optional
          error={errors.phone}
          id={fieldId('phone')}
          errorId={errorId('phone')}
        >
          <input
            id={fieldId('phone')}
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={limits.phone}
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={describe('phone')}
          />
        </Field>
        <Field
          label="Company or brand"
          name="company"
          optional
          error={errors.company}
          id={fieldId('company')}
          errorId={errorId('company')}
        >
          <input
            id={fieldId('company')}
            name="company"
            type="text"
            autoComplete="organization"
            maxLength={limits.company}
            aria-invalid={Boolean(errors.company)}
            aria-describedby={describe('company')}
          />
        </Field>
      </div>

      <div className={styles.row}>
        <Field
          label="Service of interest"
          name="service"
          required
          error={errors.service}
          id={fieldId('service')}
          errorId={errorId('service')}
        >
          <select
            id={fieldId('service')}
            ref={serviceRef}
            name="service"
            required
            defaultValue={
              defaultService && (serviceChoices as readonly string[]).includes(defaultService) ? defaultService : ''
            }
            aria-invalid={Boolean(errors.service)}
            aria-describedby={describe('service')}
          >
            <option value="" disabled>
              Choose a service
            </option>
            {serviceChoices.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Project budget"
          name="budget"
          optional
          error={errors.budget}
          id={fieldId('budget')}
          errorId={errorId('budget')}
        >
          <select
            id={fieldId('budget')}
            name="budget"
            defaultValue=""
            aria-invalid={Boolean(errors.budget)}
            aria-describedby={describe('budget')}
          >
            <option value="">Prefer not to say</option>
            {budgetOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field
        label="About your project"
        name="message"
        required
        error={errors.message}
        id={fieldId('message')}
        errorId={errorId('message')}
      >
        <textarea
          id={fieldId('message')}
          name="message"
          rows={6}
          required
          minLength={limits.message.min}
          maxLength={limits.message.max}
          placeholder="What are you working on, what would you like to achieve, and is there a timeline?"
          onChange={(e) => setMessageLength(e.currentTarget.value.length)}
          aria-invalid={Boolean(errors.message)}
          aria-describedby={describe('message', `${id}-count`)}
        />
        <span id={`${id}-count`} className={styles.count} aria-live="off">
          {messageLength} / {limits.message.max}
        </span>
      </Field>

      {/* Honeypot: hidden from people and assistive tech; bots fill it in. */}
      <div className={styles.trap} aria-hidden="true">
        <label htmlFor={`${id}-website`}>Leave this field empty</label>
        <input id={`${id}-website`} name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <div className={styles.actions}>
        <button type="submit" className={buttonClass('primary')}>
          Send enquiry
        </button>
        <p className={styles.privacy}>
          Your enquiry opens in WhatsApp, ready to send. We use your details only to reply to it. See our{' '}
          <Link href="/privacy">Privacy Policy</Link>.
        </p>
      </div>

      <div ref={statusRef} tabIndex={-1} className={styles.statusRegion} aria-live="assertive" role="alert">
        {status.kind === 'error' && (
          <div className={styles.error}>
            <p>{status.message}</p>
          </div>
        )}
      </div>
    </form>
  )
}

function Field({
  label,
  name,
  id,
  errorId,
  error,
  required,
  optional,
  children,
}: {
  label: string
  name: ContactField
  id: string
  errorId: string
  error?: string
  required?: boolean
  optional?: boolean
  children: React.ReactNode
}) {
  return (
    <div className={styles.field} data-invalid={error ? '' : undefined} data-field={name}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required && (
          <span className={styles.star} aria-hidden="true">
            {' '}
            *
          </span>
        )}
        {optional && <span className={styles.optional}> (optional)</span>}
      </label>
      {children}
      {error && (
        <p id={errorId} className={styles.fieldError}>
          {error}
        </p>
      )}
    </div>
  )
}
