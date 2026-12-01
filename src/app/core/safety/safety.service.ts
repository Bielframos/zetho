import { inject, Injectable } from '@angular/core';
import { SocialApi } from '../../shared/infra/social-api';
import {
  BlockedProfile,
  ModerationAction,
  ModerationQueuePage,
  ReportReason,
  ReportResult,
  ReportTargetType,
} from './safety.types';

/** Denúncias, bloqueios e fila de moderação. Toda escrita passa pela API. */
@Injectable({ providedIn: 'root' })
export class SafetyService {
  private readonly api = inject(SocialApi);

  report(input: {
    targetType: ReportTargetType;
    targetId: string;
    reason: ReportReason;
    note?: string;
  }) {
    return this.api.request<ReportResult>('reports', 'POST', {
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason,
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    });
  }

  listBlocks(isCurrent?: () => boolean) {
    return this.api.request<{ items: BlockedProfile[] }>('blocks', 'GET', undefined, isCurrent);
  }

  block(profileId: string, isCurrent?: () => boolean) {
    return this.api.request<{ profileId: string; blocked: true }>('blocks', 'POST', { profileId }, isCurrent);
  }

  unblock(profileId: string, isCurrent?: () => boolean) {
    return this.api.request<{ profileId: string; blocked: false }>(
      `blocks/${encodeURIComponent(profileId)}`,
      'DELETE',
      undefined,
      isCurrent,
    );
  }

  moderationQueue(status: 'open' | 'closed', page = 1, pageSize = 20) {
    const query = new URLSearchParams({ status, page: String(page), pageSize: String(pageSize) });
    return this.api.request<ModerationQueuePage>(`admin/moderation/reports?${query}`, 'GET');
  }

  decide(input: { targetType: ReportTargetType; targetId: string; action: ModerationAction }) {
    return this.api.request<{ status: string; decidedAt: string; reports: number }>(
      'admin/moderation/decisions',
      'POST',
      input,
    );
  }
}
