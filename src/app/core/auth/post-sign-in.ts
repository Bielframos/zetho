import { Router } from '@angular/router';
import { takePendingAuthorizationPath } from '../connected-apps/pending-authorization';
import { ContentIntentService } from '../acquisition/content-intent.service';

/**
 * Destino depois de entrar. Um pedido de conexão de aplicativo vem primeiro.
 * Todos os destinos são internos. Nunca aceite uma URL vinda de fora.
 */
export async function navigateAfterSignIn(
  router: Router,
  intent: ContentIntentService,
  owner: string | undefined,
  options: { founder: boolean; campaign: string | null; club?: string | null; replaceUrl?: boolean },
) {
  const go = (commands: string[]) =>
    options.replaceUrl
      ? router.navigate(commands, { replaceUrl: true })
      : router.navigate(commands);
  const authorization = takePendingAuthorizationPath();
  if (authorization)
    return options.replaceUrl
      ? router.navigateByUrl(authorization, { replaceUrl: true })
      : router.navigateByUrl(authorization);
  if (options.founder) return go(['/fundador']);
  if (options.campaign) return go(['/temas', options.campaign]);
  if (options.club === 'mes') return go(['/clube-do-jogo']);
  if (options.club === 'votacao') return go(['/clube-do-jogo/votacao']);
  if (owner) intent.bind(owner);
  const target = intent.returnPath(owner);
  if (target)
    return options.replaceUrl
      ? router.navigateByUrl(target, { replaceUrl: true })
      : router.navigateByUrl(target);
  return go(['/feed']);
}
