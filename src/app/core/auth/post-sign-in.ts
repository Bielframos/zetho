import { Router } from '@angular/router';
import { ContentIntentService } from '../acquisition/content-intent.service';

/**
 * Destino depois de entrar. Só há três destinos possíveis: a insígnia de
 * fundador (`founder=1`), uma campanha de tema validada ou a intenção de
 * conteúdo já validada; nunca uma URL vinda de fora.
 */
export async function navigateAfterSignIn(
  router: Router,
  intent: ContentIntentService,
  owner: string | undefined,
  options: { founder: boolean; campaign: string | null; replaceUrl?: boolean },
) {
  const go = (commands: string[]) =>
    options.replaceUrl
      ? router.navigate(commands, { replaceUrl: true })
      : router.navigate(commands);
  if (options.founder) return go(['/fundador']);
  if (options.campaign) return go(['/temas', options.campaign]);
  if (owner) intent.bind(owner);
  const target = intent.returnPath(owner);
  if (target)
    return options.replaceUrl
      ? router.navigateByUrl(target, { replaceUrl: true })
      : router.navigateByUrl(target);
  return go(['/feed']);
}
