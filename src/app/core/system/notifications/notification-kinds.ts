/**
 * Avisos que levam a um destino gravado pela API (`targetUrl`) em vez de uma
 * Jogatina: sociais (seguidor, curtidas, voto) e lançamento de jogo.
 */
export const LINKED_NOTIFICATION_TYPES = [
  'new_follower',
  'entry_like',
  'list_like',
  'review_vote',
  'game_release',
] as const;
export type LinkedNotificationType = (typeof LINKED_NOTIFICATION_TYPES)[number];

const LINK_COPY: Record<
  LinkedNotificationType,
  { icon: string; label: string; groupedLabel?: string }
> = {
  new_follower: {
    icon: 'ph-user-plus',
    label: 'Ver perfil',
    groupedLabel: 'Ver conexões',
  },
  entry_like: { icon: 'ph-heart', label: 'Ver jogo' },
  list_like: { icon: 'ph-heart', label: 'Ver lista' },
  review_vote: { icon: 'ph-arrow-fat-up', label: 'Ver reviews' },
  game_release: { icon: 'ph-rocket-launch', label: 'Ver jogo' },
};

export function isLinkedNotificationType(
  type: string | undefined | null,
): type is LinkedNotificationType {
  return (LINKED_NOTIFICATION_TYPES as readonly string[]).includes(type ?? '');
}

export function linkedNotificationCopy(type: string, actorCount = 1) {
  if (!isLinkedNotificationType(type)) return null;
  const copy = LINK_COPY[type];
  return {
    icon: copy.icon,
    label: actorCount > 1 && copy.groupedLabel ? copy.groupedLabel : copy.label,
  };
}

/** Só caminhos internos do app: nada de `//host` ou esquemas externos. */
export function isSafeInternalUrl(targetUrl: string | undefined | null) {
  return !!targetUrl && targetUrl.startsWith('/') && !targetUrl.startsWith('//');
}
