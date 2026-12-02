import type { AuditLogEntry, RegistrationSubmission } from '../types/adns';

export type DashboardArchiveMode = 'EXCLUDED_ONLY' | 'ALL_HISTORY' | 'SINGLE';

export const ARCHIVE_ALL_MARKER = '[ARQUIVO_DASHBOARD:TODOS]';
export const ARCHIVE_ITEM_MARKER = '[ARQUIVO_DASHBOARD:ITEM]';
export const ARCHIVE_BULK_TARGET_ID = 'DASHBOARD_APROVADOS';

export interface DashboardArchiveState {
  archivedSubmissionIds: Set<string>;
  archivedBeforeMs: number | null;
}

export function extractDashboardArchiveState(
  auditLogs: AuditLogEntry[],
): DashboardArchiveState {
  const archivedSubmissionIds = new Set<string>();
  let archivedBeforeMs: number | null = null;

  for (const entry of auditLogs) {
    if (
      entry.actorRole !== 'ADMIN_GERAL' ||
      entry.action !== 'EDICAO' ||
      entry.targetType !== 'SUBMISSION'
    ) {
      continue;
    }

    if (
      entry.summary.startsWith(ARCHIVE_ALL_MARKER) ||
      entry.targetId === ARCHIVE_BULK_TARGET_ID
    ) {
      const ts = Date.parse(entry.createdAt);
      if (!Number.isNaN(ts)) {
        archivedBeforeMs =
          archivedBeforeMs === null ? ts : Math.max(archivedBeforeMs, ts);
      }
      continue;
    }

    if (entry.summary.startsWith(ARCHIVE_ITEM_MARKER) && entry.targetId) {
      archivedSubmissionIds.add(entry.targetId);
    }
  }

  return { archivedSubmissionIds, archivedBeforeMs };
}

export function isSubmissionArchivedFromDashboard(
  submission: RegistrationSubmission,
  state: DashboardArchiveState,
): boolean {
  if (state.archivedSubmissionIds.has(submission.id)) {
    return true;
  }

  if (state.archivedBeforeMs !== null) {
    const refIso =
      submission.reviewedAt || submission.updatedAt || submission.submittedAt;
    const refMs = Date.parse(refIso);
    if (!Number.isNaN(refMs) && refMs <= state.archivedBeforeMs) {
      return true;
    }
  }

  return false;
}

export function formatAuditSummaryForDisplay(summary: string): string {
  if (summary.startsWith(ARCHIVE_ALL_MARKER)) {
    return summary.slice(ARCHIVE_ALL_MARKER.length).trim();
  }
  if (summary.startsWith(ARCHIVE_ITEM_MARKER)) {
    return summary.slice(ARCHIVE_ITEM_MARKER.length).trim();
  }
  return summary;
}
