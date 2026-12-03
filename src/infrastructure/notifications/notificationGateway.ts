import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

import type { LocalNotice, NotificationPermission, NotificationScheduler } from '@/domain/ports'

const CHANNEL_ID = 'kindy-reminders'

/** Local notifications on Android: no server, nothing leaves the phone. */
class NativeNotificationScheduler implements NotificationScheduler {
  private channelName: string | undefined

  async permission(): Promise<NotificationPermission> {
    return toPermission((await LocalNotifications.checkPermissions()).display)
  }

  async requestPermission(): Promise<NotificationPermission> {
    return toPermission((await LocalNotifications.requestPermissions()).display)
  }

  async reconcile(notices: LocalNotice[], channelName: string): Promise<void> {
    if (this.channelName !== channelName) {
      // Creating it again only renames it; the user's own channel settings stay.
      await LocalNotifications.createChannel({
        id: CHANNEL_ID,
        name: channelName,
        importance: 3,
        visibility: 0,
      })
      this.channelName = channelName
    }
    await this.cancelAll()
    if (!notices.length) return
    await LocalNotifications.schedule({
      notifications: notices.map((notice) => ({
        id: notice.id,
        title: notice.title,
        body: notice.body,
        channelId: CHANNEL_ID,
        // Inexact: Android may deliver it up to an hour late, but Kindy never
        // sends the user to the "alarms & reminders" system setting.
        isExactNotification: false,
        schedule: { at: new Date(notice.at), allowWhileIdle: true },
        extra: { link: notice.link },
      })),
    })
  }

  async cancelAll(): Promise<void> {
    const { notifications } = await LocalNotifications.getPending()
    if (!notifications.length) return
    await LocalNotifications.cancel({
      notifications: notifications.map((notification) => ({ id: notification.id })),
    })
  }

  async onOpen(listener: (link: string | undefined) => void): Promise<void> {
    await LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
      const link: unknown = action.notification.extra?.link
      listener(typeof link === 'string' ? link : undefined)
    })
  }
}

function toPermission(state: string): NotificationPermission {
  if (state === 'granted') return 'granted'
  if (state === 'denied') return 'denied'
  return 'prompt'
}

/** Browsers get no notifications; Settings still shows what would be planned. */
class NoNotificationScheduler implements NotificationScheduler {
  async permission(): Promise<NotificationPermission> {
    return 'unavailable'
  }
  async requestPermission(): Promise<NotificationPermission> {
    return 'unavailable'
  }
  async reconcile(): Promise<void> {}
  async cancelAll(): Promise<void> {}
  async onOpen(): Promise<void> {}
}

let scheduler: NotificationScheduler | undefined

export function getNotificationScheduler(): NotificationScheduler {
  scheduler ??= Capacitor.isNativePlatform()
    ? new NativeNotificationScheduler()
    : new NoNotificationScheduler()
  return scheduler
}
