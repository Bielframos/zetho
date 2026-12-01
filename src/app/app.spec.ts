import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the application router outlet', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).not.toBeNull();
  });

  describe('navegação do perfil em cards', () => {
    it('preenche 3 linhas inteiras (2+1, 1+1+1, 1+2) numa grade de 3 colunas', () => {
      const { profileTabs } = TestBed.createComponent(App).componentInstance;
      const total = profileTabs.reduce((sum, tab) => sum + tab.span, 0);
      expect(total % 3).toBe(0);

      let column = 0;
      for (const tab of profileTabs) {
        column += tab.span;
        expect(column).toBeLessThanOrEqual(3);
        if (column === 3) column = 0;
      }
      expect(column).toBe(0);
      expect(profileTabs.map((tab) => tab.span)).toEqual([2, 1, 1, 1, 1, 1, 2]);
    });

    it('mantém todos os destinos do perfil', () => {
      const { profileTabs } = TestBed.createComponent(App).componentInstance;
      expect(profileTabs.map((tab) => tab.key)).toEqual([
        'games', 'diario', 'listas', 'conexoes', 'reviews', 'conquistas', 'estatisticas',
      ]);
    });

    it('conta a biblioteca no número de Jogos, sem a lista de desejos', () => {
      const app = TestBed.createComponent(App).componentInstance;
      expect(
        app.profileGamesTotal({
          totalsCompleted: 5,
          totalsBacklog: 4,
          totalsPlaying: 1,
          totalsDropped: 2,
          totalsWishlist: 3,
        } as any),
      ).toBe(12);
    });
  });
});
