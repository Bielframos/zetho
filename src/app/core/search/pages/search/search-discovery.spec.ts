import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SearchDiscovery } from './search-discovery';
import { AuthStore } from '../../../auth/auth.store';
import { GameService } from '../../../games/games.service';
import { ZStatsService } from '../../../zStats/zStats.service';
import { RecentSearchesStore } from '../../recent-searches.store';
import { UiGameCard } from '../../../../shared/ui/game-card/game-card';

@Component({ selector: 'ui-game-card', standalone: true, template: '{{ game().name }}' })
class StubGameCard {
  game = input.required<{ name: string }>();
  transitionScope = input<string>();
  priority = input(false);
  entryStatus = input<unknown>();
}

const flush = () => new Promise((resolve) => setTimeout(resolve));

const game = (id: string) => ({ $id: id, name: 'Jogo ' + id, slug: 'jogo-' + id });

describe('SearchDiscovery', () => {
  let fixture: ComponentFixture<SearchDiscovery>;
  let trending: jasmine.Spy;
  let upcoming: jasmine.Spy;
  const items = signal<string[]>([]);
  let recent: jasmine.SpyObj<Pick<RecentSearchesStore, 'remove' | 'clear'>> & {
    items: typeof items;
  };

  beforeEach(async () => {
    items.set([]);
    trending = jasmine.createSpy('getTrendingGames').and.resolveTo([game('a'), game('b')]);
    upcoming = jasmine
      .createSpy('getUpcomingHypedGames')
      .and.resolveTo({ total: 1, rows: [game('c')] });
    recent = Object.assign(jasmine.createSpyObj('RecentSearchesStore', ['remove', 'clear']), {
      items,
    });

    await TestBed.configureTestingModule({
      imports: [SearchDiscovery],
      providers: [
        provideRouter([]),
        { provide: ZStatsService, useValue: { getTrendingGames: trending } },
        { provide: GameService, useValue: { getUpcomingHypedGames: upcoming } },
        { provide: AuthStore, useValue: { profile: () => ({ fingerprint: 'fp' }) } },
        { provide: RecentSearchesStore, useValue: recent },
      ],
    })
      .overrideComponent(SearchDiscovery, {
        remove: { imports: [UiGameCard] },
        add: { imports: [StubGameCard] },
      })
      .compileComponents();
  });

  function create(showGames = true) {
    fixture = TestBed.createComponent(SearchDiscovery);
    fixture.componentRef.setInput('showGames', showGames);
    fixture.detectChanges();
  }

  it('carrega jogos em alta e mais aguardados sem precisar digitar', async () => {
    create();
    expect(fixture.nativeElement.querySelector('[aria-label="Carregando jogos em alta"]')).not.toBeNull();
    await flush();
    fixture.detectChanges();

    expect(trending).toHaveBeenCalledOnceWith({ total: 8 });
    expect(upcoming).toHaveBeenCalledOnceWith({ pageSize: 4, offset: 0, fingerprint: 'fp' });
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Jogo a');
    expect(text).toContain('Jogo c');
    const seeAll = fixture.nativeElement.querySelector('a[href*="view=hyped-upcoming"]');
    expect(seeAll?.textContent).toContain('Ver todos');
  });

  it('na busca de perfis não carrega vitrines de jogos', async () => {
    create(false);
    await flush();
    fixture.detectChanges();
    expect(trending).not.toHaveBeenCalled();
    expect(upcoming).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).not.toContain('Em alta');
  });

  it('mostra erro com nova tentativa por seção', async () => {
    trending.and.rejectWith(new Error('offline'));
    spyOn(console, 'error');
    create();
    await flush();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Não foi possível carregar os jogos em alta.');
    expect(fixture.nativeElement.textContent).toContain('Jogo c');

    trending.and.resolveTo([game('z')]);
    const retry = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (button) => button.textContent?.includes('Tentar novamente'),
    )!;
    retry.click();
    await flush();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Jogo z');
  });

  it('lista buscas recentes que podem ser escolhidas, removidas ou limpas', () => {
    items.set(['Celeste', 'Hades']);
    create(false);
    const picked: string[] = [];
    fixture.componentInstance.pick.subscribe((term) => picked.push(term));

    const chips = fixture.nativeElement.querySelectorAll('ul[aria-label="Buscas recentes"] > li');
    expect(chips.length).toBe(2);
    (chips[0].querySelector('button') as HTMLButtonElement).click();
    expect(picked).toEqual(['Celeste']);

    const remove = fixture.nativeElement.querySelector(
      'button[aria-label="Remover Hades das buscas recentes"]',
    ) as HTMLButtonElement;
    remove.click();
    expect(recent.remove).toHaveBeenCalledWith('Hades');

    const clear = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Limpar',
    )!;
    clear.click();
    expect(recent.clear).toHaveBeenCalled();
  });

  it('sem buscas recentes, a seção não aparece', () => {
    create(false);
    expect(fixture.nativeElement.textContent).not.toContain('Buscas recentes');
  });
});
