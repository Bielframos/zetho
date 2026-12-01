import {
  Component,
  computed,
  effect,
  inject,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { ThemesService } from '../../../themes/themes.service';
import { ProfileTheme } from '../../../themes/themes.types';
import { AuthStore } from '../../../auth/auth.store';
import { getThemeMediaUrl } from '../../../themes/theme-media';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { UiTab, UiTabs } from '../../../../shared/ui/tabs';
import { UiLoading } from '../../../../shared/ui/loading';
import { ZCoinsService } from '../../zcoins.service';
import { ZCoinStatementStore } from '../../zcoin-statement.store';
import { ZCoinEarningCategory, ZCoinEarningRule } from '../../zcoins.types';

type ShopTab = 'temas' | 'ganhar' | 'extrato';

const CATEGORY_LABEL: Record<ZCoinEarningCategory, string> = {
  activity: 'Atividade',
  bonus: 'Bônus',
  badge: 'Insígnias',
};

@Component({
  selector: 'z-shop',
  standalone: true,
  imports: [CommonModule, UiTabs, UiLoading],
  providers: [ZCoinStatementStore],
  templateUrl: './shop.html',
})
export class ShopPage implements OnInit {
  private title = inject(Title);
  private themesService = inject(ThemesService);
  authStore = inject(AuthStore);
  private notification = inject(NotificationStore);
  private zcoins = inject(ZCoinsService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  statement = inject(ZCoinStatementStore);

  themes: ProfileTheme[] = [];
  isLoading = true;
  buyingThemeId: string | null = null;

  readonly tabs: UiTab[] = [
    { id: 'temas', label: 'Temas' },
    { id: 'ganhar', label: 'Como ganhar' },
    { id: 'extrato', label: 'Extrato' },
  ];
  activeTab = signal<ShopTab>('temas');

  rules = signal<ZCoinEarningRule[]>([]);
  rulesLoading = signal(false);
  rulesError = signal<string | null>(null);
  ruleGroups = computed(() =>
    (['activity', 'bonus', 'badge'] as const)
      .map((category) => ({
        category,
        label: CATEGORY_LABEL[category],
        rules: this.rules().filter((rule) => rule.category === category),
      }))
      .filter((group) => group.rules.length > 0),
  );

  balance = computed(() => Number(this.authStore.profile()?.zcoinBalance ?? 0));

  constructor() {
    this.title.setTitle('Zetho | Loja');

    // Troca de sessão com o extrato aberto: recarrega para a nova pessoa.
    effect(() => {
      this.authStore.profile()?.userId;
      if (untracked(() => this.activeTab()) === 'extrato') {
        void untracked(() => this.statement.load());
      }
    });
  }

  async ngOnInit() {
    const tab = this.route.snapshot.queryParamMap.get('aba');
    if (tab === 'ganhar' || tab === 'extrato') this.onTabChange(tab, false);
    await this.loadData();
  }

  onTabChange(id: string, updateUrl = true) {
    const tab: ShopTab =
      id === 'ganhar' || id === 'extrato' ? id : 'temas';
    this.activeTab.set(tab);
    if (tab === 'ganhar') void this.loadRules();
    if (tab === 'extrato') void this.statement.load();
    if (updateUrl) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { aba: tab === 'temas' ? null : tab },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }
  }

  async loadRules(force = false) {
    if (this.rulesLoading() || (!force && this.rules().length)) return;
    this.rulesLoading.set(true);
    this.rulesError.set(null);
    try {
      this.rules.set(await this.zcoins.getEarningRules());
    } catch {
      this.rulesError.set('Não foi possível carregar as regras agora.');
    } finally {
      this.rulesLoading.set(false);
    }
  }

  formatDate(iso: string) {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleDateString('pt-BR', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
  }

  async loadData() {
    this.isLoading = true;
    try {
      this.themes = await this.themesService.listThemes();
    } catch (e) {
      console.error(e);
    } finally {
      this.isLoading = false;
    }
  }

  getMediaUrl(imageId: string) {
    return getThemeMediaUrl(imageId);
  }

  ownsTheme(theme: ProfileTheme) {
    return (
      this.authStore.profile()?.unlockedThemes?.includes(theme.$id) ?? false
    );
  }

  isActiveTheme(theme: ProfileTheme) {
    return this.authStore.profile()?.activeThemeId === theme.$id;
  }

  async buyTheme(theme: ProfileTheme) {
    if (this.ownsTheme(theme)) {
      this.buyingThemeId = theme.$id;

      try {
        await this.themesService.equipTheme(theme.$id);
        this.authStore.setActiveTheme(theme.$id);
        this.notification.show({
          message: `Tema "${theme.name}" equipado.`,
          type: 'success',
        });
      } catch (e: any) {
        this.notification.show({
          message: e.message || 'Erro ao equipar tema.',
          type: 'error',
        });
      } finally {
        this.buyingThemeId = null;
      }
      return;
    }

    if (
      confirm(
        `Deseja comprar e equipar o tema "${theme.name}" por ${theme.price} z-coins?`,
      )
    ) {
      this.buyingThemeId = theme.$id;

      try {
        await this.themesService.buyTheme(theme.$id);
        await this.themesService.equipTheme(theme.$id);
        this.authStore.addUnlockedTheme(theme.$id);
        this.authStore.setActiveTheme(theme.$id);
        this.notification.show({
          message: `Tema "${theme.name}" comprado e equipado com sucesso.`,
          type: 'success',
        });
      } catch (e: any) {
        this.notification.show({
          message:
            e.message || 'Erro ao comprar tema. Verifique seu saldo de z-coins.',
          type: 'error',
        });
      } finally {
        this.buyingThemeId = null;
      }
    }
  }
}
