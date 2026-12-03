import type { DeviceCalendarEvent } from './calendar'
import type { PeopleSnapshot } from './peopleWidget'
import type { ComingUpSnapshot } from './widget'
import type { ContactUpdate, RemoteContactFields } from './contactSync'
import type {
  Circle,
  ContactDate,
  ContactEvent,
  ImportantEvent,
  Interaction,
  KindyData,
  Note,
  Person,
  Relationship,
  Reminder,
  UpcomingItem,
} from './model'

export interface PersonRepository {
  listPeople(options?: { includeArchived?: boolean; includeDeleted?: boolean }): Promise<Person[]>
  getPerson(id: string): Promise<Person | null>
  savePerson(person: Person): Promise<void>
  softDeletePerson(id: string, deletedAt: number): Promise<void>
  restorePerson(id: string): Promise<void>
}

export interface CircleRepository {
  listCircles(): Promise<Circle[]>
}

export interface RelationshipRepository {
  listRelationships(personId: string): Promise<Relationship[]>
}

export interface NoteRepository {
  listNotes(personId: string): Promise<Note[]>
}

export interface EventRepository {
  listEvents(): Promise<ImportantEvent[]>
}

export interface ReminderRepository {
  listReminders(): Promise<Reminder[]>
}

export interface InteractionRepository {
  listInteractions(personId: string): Promise<Interaction[]>
}

export interface KindyRepository
  extends
    PersonRepository,
    CircleRepository,
    RelationshipRepository,
    NoteRepository,
    EventRepository,
    ReminderRepository,
    InteractionRepository {
  initialize(): Promise<void>
  close(): Promise<void>
  /** Deletes this store and everything in it; it cannot be undone. */
  destroy(): Promise<void>
  getData(): Promise<KindyData>
  replaceData(data: KindyData): Promise<void>
  listUpcoming(now: number, limit?: number): Promise<UpcomingItem[]>
  search(query: string): Promise<Person[]>
}

export interface ExternalContactsGateway {
  /**
   * Fixes the account every later call asks Google for; null when no account
   * is connected. Without an account, `restore` never connects.
   */
  useAccount(account: KindyAccount | null): void
  getConnection(): Promise<ExternalContactsConnection | null>
  /**
   * Shows Google's consent. With an account in use only that account is
   * accepted (AccountMismatchError otherwise); without one the user picks.
   */
  authorize(): Promise<ExternalContactsConnection>
  /** Reconnects the account in use without any Google UI; null when that is not possible. */
  restore(): Promise<ExternalContactsConnection | null>
  listCandidates(pageToken?: string): Promise<ExternalContactsPage>
  /** Contacts changed or deleted since the sync token; pass `pageToken` for the next page. */
  fetchChanges(syncToken: string, pageToken?: string): Promise<ExternalContactsChangeSet>
  getContactFields(resourceName: string): Promise<{ etag: string } & RemoteContactFields>
  updateContactFields(
    resourceName: string,
    etag: string,
    update: ContactUpdate,
  ): Promise<{ etag: string }>
  createContact(input: NewExternalContact): Promise<{ resourceName: string; etag: string }>
  /** Replaces the contact photo with an image given as a data URL. */
  updateContactPhoto(resourceName: string, photo: string): Promise<{ etag: string }>
  /** Withdraws Kindy's Google access for the account in use. */
  revoke(): Promise<void>
  /** Shows the contact in the phone's Contacts app, or in Google Contacts on the web. */
  openContact(resourceName: string): Promise<'app' | 'web'>
}

export interface NewExternalContact {
  givenName: string
  familyName?: string
  birthday: ContactDate | null
  events: ContactEvent[]
  phones: string[]
  emails: string[]
}

export interface ExternalContactsConnection {
  provider: 'google'
  providerAccountId: string
  /** The account's email; Google needs it to authorise that exact account again. */
  email?: string
  displayName?: string
}

/** The Google account Kindy's data belongs to (ADR 0005). */
export interface KindyAccount {
  id: string
  email: string
  displayName?: string
}

/** Google returned another account than the one Kindy's data belongs to. */
export class AccountMismatchError extends Error {
  constructor() {
    super('Google returned a different account')
    this.name = 'AccountMismatchError'
  }
}

export interface ExternalContactSnapshot {
  resourceName: string
  etag: string
  displayName: string
  givenName?: string
  familyName?: string
  photoUrl?: string
  birthday?: ContactDate
  events: ContactEvent[]
  contactPoints: Array<{
    providerFieldId: string
    kind: 'phone' | 'email' | 'address' | 'url'
    label: string
    value: string
  }>
}

export interface ExternalContactsPage {
  contacts: ExternalContactSnapshot[]
  nextPageToken?: string
  nextSyncToken?: string
}

export interface ExternalContactsChangeSet {
  contacts: ExternalContactSnapshot[]
  deletedResourceNames: string[]
  /** More changes follow on another page; the sync token is final on the last page only. */
  nextPageToken?: string
  nextSyncToken: string
  requiresFullRefresh: boolean
}

export interface SecurityGateway {
  availability(): Promise<boolean>
  isAppLockEnabled(): Promise<boolean>
  setAppLockEnabled(enabled: boolean): Promise<void>
  authenticate(): Promise<boolean>
  getDatabasePassphrase(): Promise<string>
}

export type NotificationPermission = 'granted' | 'denied' | 'prompt' | 'unavailable'

/** One notification as the phone schedules it: already worded, and privacy-filtered. */
export interface LocalNotice {
  /** A positive 31-bit id. */
  id: number
  at: number
  title: string
  body: string
  /** The kindy:// link a tap opens. */
  link?: string
  /** Show on the minute, when Android allows exact alarms; otherwise up to an hour late. */
  exact?: boolean
}

/** The phone's local notifications. */
export interface NotificationScheduler {
  permission(): Promise<NotificationPermission>
  requestPermission(): Promise<NotificationPermission>
  /** Whether Android lets Kindy set alarms that go off on the minute (Android 12 and later). */
  exactAlarms(): Promise<NotificationPermission>
  /** Opens Android's "Alarms & reminders" setting for Kindy; resolves when the user returns. */
  requestExactAlarms(): Promise<NotificationPermission>
  /** Replaces every notification Kindy scheduled before with these. */
  reconcile(notices: LocalNotice[], channelName: string): Promise<void>
  cancelAll(): Promise<void>
  /** Called with the notice's link when the user taps a notification. */
  onOpen(listener: (link: string | undefined) => void): Promise<void>
}

/** Hands the home-screen widget its prepared, already privacy-filtered content. */
export interface WidgetSnapshotWriter {
  writeComingUp(snapshot: ComingUpSnapshot): Promise<void>
  /** Favourites, circles and single-person widgets, and the launcher search shortcuts. */
  writePeople(snapshot: PeopleSnapshot): Promise<void>
}

/** A single Kindy backup in the user's own cloud storage (Google Drive app folder). */
export interface CloudBackupGateway {
  latest(): Promise<CloudBackupInfo | null>
  upload(content: string): Promise<CloudBackupInfo>
  download(id: string): Promise<string>
  /** Deletes Kindy's backup file from the app folder of the connected account. */
  remove(): Promise<void>
}

export interface CloudBackupInfo {
  id: string
  modifiedAt: number
  sizeBytes: number
}

export interface PhotoStore {
  importPhoto(uri: string): Promise<{ profileRef: string; thumbnailRef: string }>
  removePhoto(ref: string): Promise<void>
}

export interface Clock {
  now(): number
}

export interface IdGenerator {
  next(): string
}

export type CalendarPermission = 'granted' | 'denied' | 'prompt'

export interface DeviceCalendar {
  id: string
  name: string
  accountName?: string
  isPrimary: boolean
}

export interface NewCalendarEvent {
  calendarId: string
  title: string
  startsAt: number
  endsAt: number
  allDay: boolean
  location?: string
  description?: string
}

/** The phone's own calendar storage, which holds Google and other calendars alike. */
export interface DeviceCalendarGateway {
  permission(): Promise<CalendarPermission>
  requestPermission(): Promise<CalendarPermission>
  /** Calendars Kindy may add appointments to. */
  listCalendars(): Promise<DeviceCalendar[]>
  listEvents(from: number, to: number): Promise<DeviceCalendarEvent[]>
  createEvent(input: NewCalendarEvent): Promise<{ id: string }>
  /** Changes title, time or place of an appointment Kindy created earlier. */
  updateEvent(id: string, input: Omit<NewCalendarEvent, 'calendarId'>): Promise<void>
  /** Shows the appointment in the phone's own calendar app. */
  openEvent(id: string, startsAt: number, endsAt?: number): Promise<void>
}
