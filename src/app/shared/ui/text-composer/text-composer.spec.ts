import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RichTextEditorComponent } from '../rich-text-editor/rich-text-editor';
import { UiTextComposer } from './text-composer';

@Component({
  imports: [UiTextComposer, RichTextEditorComponent],
  template: `
    <ui-text-composer
      trigger="Participar"
      label="Respondendo a"
      subject="Ana"
      action="Responder"
      [busy]="busy()"
      [disabled]="!content()"
      (send)="send(content())"
    >
      <ng-template let-mobile>
        <app-rich-text-editor
          #editor
          [compact]="mobile"
          [mentionSearch]="search"
          [content]="content()"
          (contentChange)="content.set($event)"
        />
      </ng-template>
    </ui-text-composer>
  `,
})
class ComposerHost {
  readonly content = signal('');
  readonly busy = signal(false);
  readonly send = jasmine.createSpy();
  readonly search = async () => [{ label: 'Hades', href: '/jogo/hades' }];
}

describe('UiTextComposer', () => {
  function setup(mobile = true) {
    const media = window.matchMedia(mobile ? 'all' : 'not all');
    spyOn(window, 'matchMedia').and.returnValue(media);
    const fixture = TestBed.createComponent(ComposerHost);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const click = (selector: string) => {
      root.querySelector<HTMLButtonElement>(selector)!.click();
      fixture.detectChanges();
    };
    return { root, fixture, click, host: fixture.componentInstance };
  }

  it('mantém a edição e as ferramentas visíveis na página no desktop', () => {
    const { root } = setup(false);
    expect(root.querySelector('dialog')).toBeNull();
    expect(root.querySelector('.ProseMirror')).toBeTruthy();
    expect(root.querySelector('[title="Negrito"]')).toBeTruthy();
  });

  it('abre sob demanda, mantém o texto ao expandir e envia uma única vez', () => {
    const { root, host, fixture, click } = setup();
    expect(root.querySelector('.ProseMirror')).toBeNull();
    click('[aria-haspopup="dialog"]');
    const field = root.querySelector<HTMLElement>('.ProseMirror')!;
    expect(document.activeElement).toBe(field);
    expect(root.querySelector('[title="Negrito"]')).toBeNull();
    click('[type=submit]');
    expect(host.send).not.toHaveBeenCalled();
    host.content.set('<p>Minha resposta</p>');
    fixture.detectChanges();
    click('[aria-label="Expandir editor"]');
    click('[aria-label="Formatação"]');
    expect(root.querySelector('[title="Negrito"]')).toBeTruthy();
    expect(root.querySelector('.ProseMirror')).toBe(field);
    click('[type=submit]');
    expect(host.send).toHaveBeenCalledOnceWith('<p>Minha resposta</p>');
    host.busy.set(true);
    fixture.detectChanges();
    click('[type=submit]');
    click('[aria-label="Fechar editor"]');
    expect(host.send).toHaveBeenCalledTimes(1);
    expect(root.querySelector('dialog[open]')).toBeTruthy();
  });

  it('mantém o foco na busca de menções e reinsere o resultado na resposta', async () => {
    const { root, host, fixture, click } = setup();
    click('[aria-haspopup="dialog"]');
    click('[aria-label="Inserir menção"]');
    await fixture.whenStable();
    fixture.detectChanges();
    const field = root.querySelector<HTMLInputElement>('.mention-draft input')!;
    expect(document.activeElement).toBe(field);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(host.content()).toContain('/jogo/hades');
    click('[aria-label="Fechar editor"]');
    expect(root.querySelector('dialog')).toBeNull();
    click('[aria-haspopup="dialog"]');
    expect(root.querySelector('.ProseMirror')?.textContent).toContain('Hades');
  });

  it('fecha pelo Escape do editor mesmo quando o ProseMirror cancela o evento', () => {
    const { root, click, fixture } = setup();
    click('[aria-haspopup="dialog"]');
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    event.preventDefault();
    root.querySelector('.ProseMirror')!.dispatchEvent(event);
    fixture.detectChanges();
    expect(root.querySelector('dialog')).toBeNull();
  });

  it('acompanha o teclado e a rolagem da área visível apenas enquanto aberto', () => {
    const viewport = Object.assign(new EventTarget(), {
      height: 300,
      offsetTop: 20,
    });
    spyOnProperty(window, 'visualViewport', 'get').and.returnValue(
      viewport as VisualViewport,
    );
    const { root, click } = setup();
    click('[aria-haspopup="dialog"]');
    const panel = root.querySelector('dialog')!;
    const gap = () =>
      viewport.height +
      viewport.offsetTop -
      panel.getBoundingClientRect().bottom;
    expect(gap()).toBeCloseTo(8, 0);
    viewport.height = 230;
    viewport.dispatchEvent(new Event('resize'));
    expect(gap()).toBeCloseTo(8, 0);
    viewport.offsetTop = 50;
    viewport.dispatchEvent(new Event('scroll'));
    expect(gap()).toBeCloseTo(8, 0);
    click('[aria-label="Fechar editor"]');
    viewport.height = 150;
    viewport.dispatchEvent(new Event('resize'));
    expect(panel.style.getPropertyValue('--visible-height')).toBe('230px');
  });
});
