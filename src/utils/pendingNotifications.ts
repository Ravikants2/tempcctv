import type { AppData } from '../types';
import { getLatestCCTVDetails } from './cctvDetails';

export type PendingNotificationCategory = 'temp-cctv' | 'hdd';

export interface PendingNotification {
  key: string;
  message: string;
  path: string;
  category: PendingNotificationCategory;
}

export function getPendingNotifications(data: AppData, userId: string): PendingNotification[] {
  const notifications: PendingNotification[] = [];
  const add = (
    key: string,
    message: string,
    path: string,
    category: PendingNotificationCategory
  ) => notifications.push({ key, message, path, category });

  data.tcCenters.forEach(center => {
    if (
      center.cctvEditEnabled &&
      center.cctvEditRequestedBy === userId &&
      center.cctvEditEnabledAt
    ) {
      add(
        `cctv-edit-enabled:${center.id}:${center.cctvEditEnabledAt}`,
        `CCTV editing has been enabled for TC Center ${center.tcCode}. You can now update the CCTV details.`,
        '/hdd-pendrive-requirement/cctv-details',
        'hdd'
      );
    }
  });

  getLatestCCTVDetails(data.cctvDetails).forEach(detail => {
    if (detail.createdBy !== userId) return;
    const message = detail.approvalStatus === 'returned'
      ? `CCTV details for TC Center ${detail.tcCode} were sent back. Update the required changes.`
      : detail.approvalStatus === 'pending' || detail.approvalStatus === 'surveillance_pending'
        ? `CCTV details for TC Center ${detail.tcCode} are pending approval.`
        : detail.approvalStatus === 'approved'
          ? `CCTV details for TC Center ${detail.tcCode} were approved.`
          : '';
    if (message) {
      add(
        `cctv-status:${detail.id}:${detail.approvalStatus}`,
        message,
        detail.approvalStatus === 'approved'
          ? '/hdd-pendrive-requirement/master-data'
          : '/hdd-pendrive-requirement/cctv-details',
        'hdd'
      );
    }
  });

  data.installations.forEach(record => {
    if (record.createdBy !== userId) return;
    if (record.approvalStatus === 'returned') {
      add(
        `installation-returned:${record.id}:${record.updatedAt}`,
        'An installation record was sent back. Update the required changes.',
        '/records',
        'temp-cctv'
      );
    } else if ((record.approvalStatus || 'pending') === 'pending') {
      add(
        `installation-pending:${record.id}:${record.updatedAt}`,
        'An installation record is pending approval.',
        '/records',
        'temp-cctv'
      );
    } else if (record.approvalStatus === 'approved' && !record.workOrderDownloadedAt) {
      add(
        `work-order-pending:${record.id}:${record.updatedAt}`,
        'An approved installation has a work order pending.',
        '/workorders',
        'temp-cctv'
      );
    } else if (record.approvalStatus === 'approved' && !record.tempCctvInstalledAt) {
      add(
        `installation-pending:${record.id}:${record.updatedAt}`,
        'A temporary CCTV installation is pending.',
        '/workorders',
        'temp-cctv'
      );
    }
  });

  return notifications;
}
