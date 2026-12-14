const NOTIFIED_REMINDERS_KEY = 'notaviva_notified_reminders_v1';

export type ReminderNotificationPermission = NotificationPermission | 'unsupported';

export function getReminderNotificationPermission(): ReminderNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestReminderNotificationPermission(): Promise<ReminderNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function loadNotifiedReminderKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(NOTIFIED_REMINDERS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((x): x is string => typeof x === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

export function markReminderKeyNotified(key: string): void {
  try {
    const next = Array.from(loadNotifiedReminderKeys()).filter((k) => k !== key);
    next.push(key);
    localStorage.setItem(NOTIFIED_REMINDERS_KEY, JSON.stringify(next.slice(-100)));
  } catch {
    // Ignore storage errors
  }
}

export async function dispatchReminderNotification(
  note: { id: string; title: string; reminderAt?: string | null },
  onOpenNote?: (noteId: string) => void
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const title = `Lembrete: ${note.title.trim() || 'Nota sem título'}`;
  const body = note.reminderAt
    ? `Programado para ${new Date(note.reminderAt).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })}`
    : 'Você tem um lembrete pendente no NotaViva.';
  const iconUrl = `${import.meta.env.BASE_URL || '/'}pwa-192x192.png`;
  const tag = `notaviva-reminder-${note.id}`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: iconUrl,
          badge: iconUrl,
          tag,
        });
        return true;
      }
    }
  } catch {
    // Fallback to Notification constructor below
  }

  try {
    const notification = new Notification(title, {
      body,
      icon: iconUrl,
      tag,
    });
    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors
      }
      onOpenNote?.(note.id);
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}
