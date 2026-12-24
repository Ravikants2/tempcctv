import { BellRing } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { getPendingNotifications, type PendingNotificationCategory } from '../../utils/pendingNotifications';

export default function NotificationPage({ category }: { category: PendingNotificationCategory }) {
  const { currentUser, data } = useAuth();
  const navigate = useNavigate();
  const notifications = currentUser
    ? getPendingNotifications(data, currentUser.id).filter(item => item.category === category)
    : [];

  return (
    <section>
      <div className="mb-6">
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Pending activity</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Notifications ({notifications.length})</h1>
      </div>
      {notifications.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No pending notifications.
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map(notification => (
            <button
              key={notification.key}
              type="button"
              className="flex w-full items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-left text-blue-900 hover:bg-blue-100"
              onClick={() => navigate(notification.path)}
            >
              <BellRing size={18} className="shrink-0" />
              <span className="flex-1 text-sm font-medium">{notification.message}</span>
              <span className="text-xs font-semibold">Open activity →</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
