import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthStore } from '../../../auth/auth.store';
import { EntryLogSheet } from '../../../zEntries/entry-log/entry-log-sheet.service';
import type { EntryLogSheetResult } from '../../../zEntries/entry-log/entry-log.types';
import { ZEntryService } from '../../../zEntries/zEntries.service';
import { ContinuePlaying } from './continue-playing';

const flush = () => new Promise((resolve) => setTimeout(resolve));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

const row = (gameId: string, extra: Record<string, unknown> = {}) => ({
  $id: 'entry-' + gameId,
  gameId,
  ownerFingerprint: 'fp-ana',
  status: 'playing',
  playtimeMinutes: 0,
  groupKey: 'none',
  game: { $id: gameId, name: 'Jogo ' + gameId, slug: 'jogo-' + gameId, coverUrl: null },
  ...extra,
});

describe('ContinuePlaying', () => {
  let fixture: ComponentFixture<ContinuePlaying>;
  const profile = signal<{ fingerprint: string } | null>({ fingerprint: 'fp-ana' });
  let getUserEntries: jasmine.Spy;
  let open: jasmine.Spy;

  beforeEach(async () => {
    profile.set({ fingerprint: 'fp-ana' });
    getUserEntries = jasmine
      .createSpy('getUserEntries')
      .and.resolveTo({ rows: [row('a', { playtimeMinutes: 750 }), row('b')], total: 2 });
    open = jasmine.createSpy('open');
    await TestBed.configureTestingModule({
      imports: [ContinuePlaying],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { profile } },
        { provide: ZEntryService, useValue: { getUserEntries } },
        { provide: EntryLogSheet, useValue: { open } },
      ],
    }).compileComponents();
  });

  async function render() {
    fixture = TestBed.createComponent(ContinuePlaying);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
  }

  const buttons = (label: string) =>
    Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).filter(
      (button) => button.getAttribute('aria-label')?.startsWith(label),
    );

  it('mostra os jogos em andamento de quem está logado, com as horas', async () => {
    await render();
    expect(getUserEntries).toHaveBeenCalledOnceWith('fp-ana', 'playing', { pageSize: 12, offset: 0 });
    const cards = fixture.nativeElement.querySelectorAll('ul[aria-label="Jogos em andamento"] > li');
    expect(cards.length).toBe(2);
    expect(cards[0].textContent).toContain('Jogo a');
    expect(cards[0].textContent).toContain('13 horas jogadas');
    expect(cards[1].textContent).toContain('Sem horas registradas');
  });

  it('não aparece quando não há jogos em andamento nem enquanto carrega', async () => {
    const pending = deferred<unknown>();
    getUserEntries.and.returnValue(pending.promise);
    fixture = TestBed.createComponent(ContinuePlaying);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();

    pending.resolve({ rows: [], total: 0 });
    await flush();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
  });

  it('some em silêncio se a leitura falhar', async () => {
    spyOn(console, 'error');
    getUserEntries.and.rejectWith(new Error('offline'));
    await render();
    expect(fixture.nativeElement.querySelector('section')).toBeNull();
  });

  it('"Zerei" abre a folha de registro com o status concluído e tira o jogo da faixa', async () => {
    open.and.resolveTo({
      entry: { ...row('a'), status: 'completed' },
      detailsSaved: true,
      rating: 4,
    } as unknown as EntryLogSheetResult);
    await render();

    buttons('Zerei')[0].click();
    await flush();
    fixture.detectChanges();

    const [game, options] = open.calls.mostRecent().args;
    expect(game).toEqual(jasmine.objectContaining({ $id: 'a', name: 'Jogo a', slug: 'jogo-a' }));
    expect(options.status).toBe('completed');
    expect(options.entry.gameId).toBe('a');
    expect(options.entry.game).toBeUndefined();
    const cards = fixture.nativeElement.querySelectorAll('ul[aria-label="Jogos em andamento"] > li');
    expect(cards.length).toBe(1);
    expect(cards[0].textContent).toContain('Jogo b');
  });

  it('"Horas" abre a folha no status atual e atualiza as horas mostradas', async () => {
    open.and.resolveTo({
      entry: { ...row('b'), playtimeMinutes: 45 },
      detailsSaved: true,
      rating: null,
    } as unknown as EntryLogSheetResult);
    await render();

    buttons('Atualizar horas')[1].click();
    await flush();
    fixture.detectChanges();

    const options = open.calls.mostRecent().args[1];
    expect(options.status).toBeUndefined();
    expect(options.returnFocus).toBe(buttons('Atualizar horas')[1]);
    expect(fixture.nativeElement.textContent).toContain('45 min jogados');
  });

  it('fechar a folha sem mudar o status mantém o jogo na faixa', async () => {
    open.and.resolveTo({ entry: null, detailsSaved: false, rating: null });
    await render();
    buttons('Zerei')[0].click();
    await flush();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('ul > li').length).toBe(2);
  });

  it('troca de sessão recarrega a faixa e descarta a resposta da conta anterior', async () => {
    const ana = deferred<unknown>();
    getUserEntries.and.returnValues(ana.promise, Promise.resolve({ rows: [row('bia')], total: 1 }));
    fixture = TestBed.createComponent(ContinuePlaying);
    fixture.detectChanges();

    profile.set({ fingerprint: 'fp-bia' });
    fixture.detectChanges();
    await flush();
    ana.resolve({ rows: [row('a')], total: 1 });
    await flush();
    fixture.detectChanges();

    expect(getUserEntries.calls.mostRecent().args[0]).toBe('fp-bia');
    const cards = fixture.nativeElement.querySelectorAll('ul > li');
    expect(cards.length).toBe(1);
    expect(cards[0].textContent).toContain('Jogo bia');
  });
  describe('setas de navegação', () => {
    const arrow = (label: string) =>
      fixture.nativeElement.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement | null;
    const list = () => fixture.nativeElement.querySelector('ul') as HTMLElement;

    /** O teste não carrega o CSS do app: fixa a geometria da faixa na mão. */
    function layout(cards: number, viewport = 300) {
      getUserEntries.and.resolveTo({
        rows: Array.from({ length: cards }, (_, i) => row('g' + i)),
        total: cards,
      });
      return render().then(() => {
        const ul = list();
        ul.style.cssText = `display:flex;overflow-x:auto;width:${viewport}px`;
        ul.querySelectorAll('li').forEach((li) => ((li as HTMLElement).style.cssText = 'flex:none;width:200px'));
        ul.scrollLeft = 0;
        ul.dispatchEvent(new Event('scroll'));
        fixture.detectChanges();
      });
    }

    function scrollTo(left: number) {
      list().scrollLeft = left;
      list().dispatchEvent(new Event('scroll'));
      fixture.detectChanges();
    }

    it('sem excedente não mostra nenhuma seta', async () => {
      await layout(1);
      expect(arrow('Jogos anteriores')).toBeNull();
      expect(arrow('Próximos jogos')).toBeNull();
    });

    it('no início só o botão de próximos está ativo, com rótulo e ligação com a faixa', async () => {
      await layout(4);
      expect(arrow('Jogos anteriores')!.disabled).toBeTrue();
      expect(arrow('Próximos jogos')!.disabled).toBeFalse();
      expect(arrow('Próximos jogos')!.getAttribute('aria-controls')).toBe(list().id);
    });

    it('no meio os dois botões ficam ativos e no fim só o de anteriores', async () => {
      await layout(4);
      scrollTo(100);
      expect(arrow('Jogos anteriores')!.disabled).toBeFalse();
      expect(arrow('Próximos jogos')!.disabled).toBeFalse();
      scrollTo(10_000);
      expect(arrow('Jogos anteriores')!.disabled).toBeFalse();
      expect(arrow('Próximos jogos')!.disabled).toBeTrue();
    });

    it('cada clique rola a largura visível, suave por padrão', async () => {
      await layout(4);
      const scrollBy = spyOn(list(), 'scrollBy') as jasmine.Spy;
      arrow('Próximos jogos')!.click();
      expect(scrollBy).toHaveBeenCalledWith({ left: 300, behavior: 'smooth' });
      scrollTo(300);
      arrow('Jogos anteriores')!.click();
      expect(scrollBy).toHaveBeenCalledWith({ left: -300, behavior: 'smooth' });
    });

    it('sem animação quando o usuário prefere menos movimento', async () => {
      await layout(4);
      spyOn(window, 'matchMedia').and.returnValue({ matches: true } as MediaQueryList);
      const scrollBy = spyOn(list(), 'scrollBy') as jasmine.Spy;
      arrow('Próximos jogos')!.click();
      expect(scrollBy).toHaveBeenCalledWith({ left: 300, behavior: 'auto' });
    });

    it('recalcula ao redimensionar a faixa', async () => {
      await layout(4);
      expect(arrow('Próximos jogos')).not.toBeNull();
      list().style.width = '1000px';
      await new Promise((resolve) => setTimeout(resolve, 100));
      fixture.detectChanges();
      expect(arrow('Próximos jogos')).toBeNull();
    });
  });
});
