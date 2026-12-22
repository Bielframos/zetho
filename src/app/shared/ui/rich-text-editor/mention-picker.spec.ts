import { TestBed } from '@angular/core/testing';
import { RichTextEditorComponent } from './rich-text-editor';
import { MentionSearch } from './mention-picker';

describe('Menções no editor do fórum', () => {
  it('antecipa os quatro tipos no foco e reutiliza as sugestões ao alternar e limpar', async () => {
    const fixture = TestBed.createComponent(RichTextEditorComponent);
    const search = jasmine.createSpy<MentionSearch>().and.callFake(async (type, q) =>
      Array.from({ length: 5 }, (_, index) => ({
        label: q || type + index,
        href: '/jogo/' + type + index,
      })),
    );
    fixture.componentRef.setInput('mentionSearch', search);
    fixture.detectChanges();
    expect(search).not.toHaveBeenCalled();
    fixture.componentInstance.editor!.view.focus();
    await fixture.whenStable();
    expect(search.calls.allArgs()).toEqual([
      ['games', ''], ['lists', ''], ['entries', ''], ['diary', ''],
    ]);
    fixture.componentInstance.openMentions();
    const picker = fixture.componentInstance.picker()!;
    const field = picker.field().nativeElement;
    const refresh = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    for (const type of ['games', 'lists', 'entries', 'diary']) {
      await refresh();
      expect(picker.results().length).toBe(5);
      expect(picker.results()[0].label).toBe(type + '0');
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    }
    picker.query.set('Hades');
    fixture.detectChanges();
    picker.query.set('');
    await refresh();
    expect(search).toHaveBeenCalledTimes(4);
    expect(picker.results()[0].label).toBe('games0');
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    expect(fixture.componentInstance.editor!.getHTML()).toContain('/jogo/games0');
  });

  it('descarta sugestões de outro perfil mesmo se a resposta chegar depois', async () => {
    const fixture = TestBed.createComponent(RichTextEditorComponent);
    let finish!: (results: { label: string; href: string }[]) => void;
    const pending: ReturnType<MentionSearch> = new Promise((resolve) => {
      finish = resolve;
    });
    fixture.componentRef.setInput('mentionSearch', () => pending);
    fixture.detectChanges();
    fixture.componentInstance.openMentions();
    fixture.detectChanges();
    const picker = fixture.componentInstance.picker()!;
    expect(picker.state()).toBe('loading');
    fixture.componentRef.setInput('mentionSearch', async () => [
      { label: 'Novo perfil', href: '/jogo/novo' },
    ]);
    fixture.detectChanges();
    finish([{ label: 'Antigo', href: '/jogo/antigo' }]);
    await fixture.whenStable();
    expect(picker.results().map((item) => item.label)).toEqual(['Novo perfil']);
  });

  it('ignora resultados antigos ao trocar o tipo e fecha com Escape', async () => {
    const fixture = TestBed.createComponent(RichTextEditorComponent);
    let finish!: (value: { label: string; href: string }[]) => void;
    const pending = new Promise<{ label: string; href: string }[]>(
      (resolve) => {
        finish = resolve;
      },
    );
    const search: MentionSearch = async (type) =>
      type === 'games'
        ? pending
        : [{ label: 'Diário · Hades', href: '/player/ana/diario/1' }];
    fixture.componentRef.setInput('mentionSearch', search);
    fixture.detectChanges();
    const editor = fixture.componentInstance.editor!;
    fixture.componentInstance.openMentions();
    const field: HTMLInputElement = fixture.nativeElement.querySelector(
      '.ProseMirror .mention-draft input',
    );
    field.value = 'Hades';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 300));
    field.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab',
        shiftKey: true,
        bubbles: true,
      }),
    );
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 300));
    finish([{ label: 'Antigo', href: '/jogo/antigo' }]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[role=option]').textContent,
    ).toContain('Diário · Hades');
    field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector(':popover-open')).toBeNull();
    expect(editor.isEmpty).toBeTrue();
  });

  it('abre com @, troca o tipo com Tab e insere um link no cursor sem estendê-lo', async () => {
    const fixture = TestBed.createComponent(RichTextEditorComponent);
    const search = jasmine
      .createSpy<MentionSearch>()
      .and.resolveTo([{ label: 'RPG & Ação', href: '/player/ana/listas/rpg' }]);
    fixture.componentRef.setInput('mentionSearch', search);
    fixture.componentRef.setInput('content', '<p>Veja aqui</p>');
    fixture.detectChanges();
    const editor = fixture.componentInstance.editor!;
    editor.commands.setTextSelection(6);
    editor.view.focus();
    document.execCommand('insertText', false, '@');
    await fixture.whenStable();
    fixture.detectChanges();
    const field: HTMLInputElement = fixture.nativeElement.querySelector(
      '.ProseMirror .mention-draft input',
    );
    expect(fixture.nativeElement.querySelector('[popover] input')).toBeNull();
    expect(document.activeElement).toBe(field);
    expect(editor.getHTML()).toBe('<p>Veja aqui</p>');
    expect(field.placeholder).toContain('jogo');
    const key = (key: string) =>
      field.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    field.value = 'RPG';
    field.dispatchEvent(new Event('input'));
    key('Tab');
    fixture.detectChanges();
    expect(field.placeholder).toContain('lista');
    await new Promise((resolve) => setTimeout(resolve, 300));
    fixture.detectChanges();
    expect(search).toHaveBeenCalledWith('lists', 'RPG');
    key('Enter');
    await fixture.whenStable();
    expect(editor.getHTML()).toBe(
      '<p>Veja <a href="/player/ana/listas/rpg">RPG &amp; Ação</a> aqui</p>',
    );
    expect(editor.isActive('link')).toBeFalse();
    const html = editor.getHTML();
    editor.commands.setContent(html);
    expect(editor.getJSON().content?.[0].content?.[1].type).toBe(
      'inlineMention',
    );
    expect(editor.getHTML()).toBe(html);
  });
});
