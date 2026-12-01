import { TestBed } from '@angular/core/testing';
import { BadgeShowcaseStore } from '../achievements.service';
import { BadgeShowcaseItem } from '../achievements.types';
import { UiProfileShowcase } from './profile-showcase';

const item = (id: string, name: string): BadgeShowcaseItem => ({
  id,
  name,
  description: '',
  unlockedAt: null,
  number: null,
});

describe('UiProfileShowcase', () => {
  const setup = (items: BadgeShowcaseItem[] | undefined) => {
    const store = {
      items: () => items,
      load: jasmine.createSpy('load').and.resolveTo(),
    };
    TestBed.configureTestingModule({
      imports: [UiProfileShowcase],
      providers: [{ provide: BadgeShowcaseStore, useValue: store }],
    });
    const fixture = TestBed.createComponent(UiProfileShowcase);
    fixture.componentRef.setInput('profileId', 'p1');
    fixture.detectChanges();
    return { fixture, store, root: fixture.nativeElement as HTMLElement };
  };

  it('mostra só os ícones em grade de 4 colunas, sem título nem link de edição', () => {
    const { root, store } = setup([
      item('founder', 'Fundador #0007'),
      item('reviews_5', 'Crítico Ativo'),
    ]);

    const list = root.querySelector('ul')!;
    expect(list.className).toContain('grid-cols-4');
    expect(list.getAttribute('aria-label')).toBe('Vitrine de insígnias');
    expect(root.querySelectorAll('li').length).toBe(2);
    expect(root.querySelector('h4')).toBeNull();
    expect(root.querySelector('a')).toBeNull();
    expect(store.load).toHaveBeenCalledWith('p1');
  });

  it('expõe o nome da insígnia na dica e para leitor de tela', () => {
    const { root } = setup([item('reviews_5', 'Crítico Ativo')]);
    const li = root.querySelector('li')!;

    expect(li.getAttribute('title')).toBe('Crítico Ativo');
    expect(li.querySelector('.sr-only')?.textContent).toContain('Crítico Ativo');
  });

  it('não renderiza nada sem insígnias, nem para o dono', () => {
    expect(setup([]).root.querySelector('section')).toBeNull();
  });

  it('não renderiza nada enquanto a vitrine não carregou', () => {
    expect(setup(undefined).root.querySelector('section')).toBeNull();
  });
});
