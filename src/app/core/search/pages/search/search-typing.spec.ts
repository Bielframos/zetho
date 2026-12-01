import { signal } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthStore } from '../../../auth/auth.store';
import { GameService } from '../../../games/games.service';
import { GenresCacheService } from '../../../games/genres-cache.service';
import { SeoService } from '../../../system/seo/seo.service';
import { ZStatsService } from '../../../zStats/zStats.service';
import { RecentSearchesStore } from '../../recent-searches.store';
import { SearchController } from '../../search.controller';
import { SearchPage } from './search';

describe('SearchPage: campo que busca sozinho', () => {
  let navigate: jasmine.Spy;
  let record: jasmine.Spy;

  function setup() {
    navigate = jasmine.createSpy('navigate').and.resolveTo(true);
    record = jasmine.createSpy('record');
    TestBed.configureTestingModule({
      imports: [SearchPage],
      providers: [
        { provide: ActivatedRoute, useValue: { queryParams: new BehaviorSubject({}) } },
        provideRouter([]),
        { provide: AuthStore, useValue: { isAuthenticated: () => true, profile: () => null } },
        { provide: SearchController, useValue: { reset: () => {}, search: () => {} } },
        { provide: GameService, useValue: { getUpcomingHypedGames: () => new Promise(() => {}) } },
        { provide: ZStatsService, useValue: { getTrendingGames: () => new Promise(() => {}) } },
        { provide: GenresCacheService, useValue: { options: signal([]), ensureLoaded: async () => {} } },
        { provide: SeoService, useValue: { apply: () => {} } },
        { provide: RecentSearchesStore, useValue: { record, items: () => [] } },
      ],
    });
    spyOn(TestBed.inject(Router), 'navigate').and.callFake(navigate as never);
    const fixture = TestBed.createComponent(SearchPage);
    fixture.detectChanges();
    return fixture;
  }

  function type(fixture: ReturnType<typeof setup>, value: string, key?: string) {
    const input = fixture.nativeElement.querySelector('input[data-search-input]') as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    if (key) input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    return input;
  }

  it('não tem botão Buscar nem o atalho de explorar por filtros no corpo; Filtros fica no cabeçalho', () => {
    const fixture = setup();
    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Explorar');
    const labels = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).map((b) =>
      b.textContent!.trim(),
    );
    expect(labels).not.toContain('Buscar');
    expect(labels.filter((l) => l.includes('Filtros')).length).toBe(1);
    expect(fixture.nativeElement.querySelector('header')?.textContent).toContain('Filtros');
  });

  it('busca depois da pausa, uma vez, com replaceUrl e sem gravar recente', fakeAsync(() => {
    const fixture = setup();
    type(fixture, 'zel');
    tick(300);
    type(fixture, 'zeld');
    tick(300);
    expect(navigate).not.toHaveBeenCalled();
    tick(60);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.calls.mostRecent().args[1]).toEqual(
      jasmine.objectContaining({ queryParams: { q: 'zeld' }, replaceUrl: true }),
    );
    expect(record).not.toHaveBeenCalled();
  }));

  it('ignora espaços nas pontas e termos abaixo do mínimo', fakeAsync(() => {
    const fixture = setup();
    type(fixture, ' ze ');
    tick(400);
    expect(navigate).not.toHaveBeenCalled();
    type(fixture, '  zelda  ');
    tick(400);
    expect(navigate.calls.mostRecent().args[1].queryParams).toEqual({ q: 'zelda' });
  }));

  it('Enter busca na hora, empilha na URL e guarda a busca recente', fakeAsync(() => {
    const fixture = setup();
    const input = type(fixture, 'zelda');
    input.form!.dispatchEvent(new Event('submit'));
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.calls.mostRecent().args[1].replaceUrl).toBeFalse();
    expect(record).toHaveBeenCalledOnceWith('zelda');
    tick(400);
    // A pausa seguinte não repete o pedido já feito pelo Enter.
    expect(navigate).toHaveBeenCalledTimes(2);
  }));

  it('apagar tudo limpa o termo da URL', fakeAsync(() => {
    const fixture = setup();
    type(fixture, 'zelda');
    tick(400);
    type(fixture, '');
    tick(400);
    expect(navigate.calls.mostRecent().args[1].queryParams).toEqual({ q: null });
  }));

  it('usa o título e o campo novos, centralizados, sem repetir o título no placeholder', () => {
    const fixture = setup();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Procurando algum jogo?');
    expect(el.querySelector('h1')?.parentElement?.classList).toContain('text-center');
    const input = el.querySelector('input[data-search-input]') as HTMLInputElement;
    expect(input.placeholder).toBe('Ex.: Hollow Knight');
    expect(el.querySelector('h1 + p')?.textContent?.trim()).toBe('Registre, avalie e veja o que a comunidade acha de cada jogo.');
    expect(el.textContent).not.toContain('começa sozinha');
  });
});
