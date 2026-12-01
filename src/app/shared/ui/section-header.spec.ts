import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiSectionHeader } from './section-header';

@Component({
  imports: [UiSectionHeader],
  template: `
    <ui-section-header
      [title]="title"
      [description]="description"
      [tone]="tone"
      headingId="sec-id"
    >
      @if (withAction) {
        <button type="button">Ação</button>
      }
    </ui-section-header>
  `,
})
class Host {
  title = 'Divulgação';
  description = '';
  tone: 'default' | 'danger' = 'default';
  withAction = false;
}

describe('UiSectionHeader', () => {
  const render = () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return fixture;
  };
  const el = (f: { nativeElement: HTMLElement }) => f.nativeElement;

  it('renderiza o título em h2 discreto com o id para aria-labelledby', () => {
    const h2 = el(render()).querySelector('h2')!;
    expect(h2.textContent).toContain('Divulgação');
    expect(h2.id).toBe('sec-id');
    expect(h2.classList).toContain('text-base');
    expect(h2.classList).toContain('font-medium');
    expect(h2.classList).toContain('text-gray-12');
  });

  it('mostra a descrição só quando informada', () => {
    const fixture = render();
    expect(el(fixture).querySelector('p')).toBeNull();
    fixture.componentInstance.description = 'Explica a seção.';
    fixture.detectChanges();
    expect(el(fixture).querySelector('p')?.textContent).toContain(
      'Explica a seção.',
    );
  });

  it('usa a cor de perigo no tom danger', () => {
    const fixture = render();
    fixture.componentInstance.tone = 'danger';
    fixture.detectChanges();
    expect(el(fixture).querySelector('h2')!.classList).toContain('text-danger');
  });

  it('projeta a ação e esconde o espaço quando não há ação', () => {
    const fixture = render();
    expect(el(fixture).querySelector('button')).toBeNull();
    fixture.componentInstance.withAction = true;
    fixture.detectChanges();
    expect(el(fixture).querySelector('button')?.textContent).toContain('Ação');
  });
});
