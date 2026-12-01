import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ListController } from '../../../../lists/list.controller';
import { ListService } from '../../../../lists/list.service';
import { ProfileStore } from '../../../../userProfiles/profile.store';
import { ListItemNote } from './list-item-note';

const baseItem = {
  $id: 'item-1',
  list: 'list-1',
  orderKey: 'a0',
  game: { $id: 'g1', name: 'Chrono Trigger', slug: 'chrono-trigger' },
} as any;

describe('ListItemNote', () => {
  let fixture: ComponentFixture<ListItemNote>;
  let updateItemNote: jasmine.Spy;

  function render(item: any, editable: boolean) {
    updateItemNote = jasmine.createSpy('updateItemNote').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [{ provide: ListController, useValue: { updateItemNote } }],
    });
    fixture = TestBed.createComponent(ListItemNote);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('editable', editable);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('shows the note as plain text and no editing to visitors', () => {
    const root = render({ ...baseItem, note: '<b>Meu favorito</b>' }, false);
    expect(root.querySelector('p')?.textContent?.trim()).toBe('<b>Meu favorito</b>');
    expect(root.querySelector('b')).toBeNull();
    expect(root.querySelector('button')).toBeNull();
  });

  it('lets the owner add a note with a counter and saves the trimmed text', async () => {
    const root = render(baseItem, true);
    const toggle = root.querySelector('button')!;
    expect(toggle.textContent).toContain('Adicionar nota');
    toggle.click();
    await settle();

    const field = root.querySelector('textarea')!;
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('maxlength')).toBe('280');
    field.value = '  Zerei na casa do meu primo.  ';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.textContent).toContain('31/280');

    root.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(updateItemNote).toHaveBeenCalledWith(baseItem, 'Zerei na casa do meu primo.');
    expect(root.querySelector('textarea')).toBeNull();
    expect(document.activeElement?.textContent).toContain('nota');
  });

  it('keeps the typed text and explains the problem when saving fails', async () => {
    const root = render({ ...baseItem, note: 'Antiga' }, true);
    updateItemNote.and.rejectWith(
      Object.assign(
        new Error(JSON.stringify({ message: 'A nota pode ter até 280 caracteres' })),
        { status: 400 },
      ),
    );
    root.querySelector('button')!.click();
    await settle();
    const field = root.querySelector('textarea')!;
    field.value = 'Nova nota';
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    root.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();

    expect(root.querySelector('textarea')?.value).toBe('Nova nota');
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'A nota pode ter até 280 caracteres',
    );
  });

  it('removes the note when saved empty and cancels with Escape', async () => {
    const root = render({ ...baseItem, note: 'Antiga' }, true);
    root.querySelector('button')!.click();
    await settle();
    const field = root.querySelector('textarea')!;
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(root.querySelector('textarea')).toBeNull();
    expect(updateItemNote).not.toHaveBeenCalled();

    root.querySelector('button')!.click();
    await settle();
    const again = root.querySelector('textarea')!;
    again.value = '   ';
    again.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    root.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(updateItemNote).toHaveBeenCalledWith(jasmine.anything(), null);
  });
});

describe('ListController item notes', () => {
  it('updates only the note and keeps it through a reorder', async () => {
    const service = {
      updateItemNote: jasmine
        .createSpy()
        .and.resolveTo({ ...baseItem, note: 'Nota salva' }),
      reorderItems: jasmine.createSpy().and.resolveTo({
        reorderedRows: [{ $id: 'item-1', $tableId: 'list_items', orderKey: 'b0' }],
        updatedList: undefined,
      }),
    };
    const controller = new ListController(
      { current: signal(null) } as unknown as ProfileStore,
      service as unknown as ListService,
    );
    controller.list.set({ $id: 'list-1' } as any);
    controller.items.set([{ ...baseItem }, { ...baseItem, $id: 'item-2', orderKey: 'c0' }]);

    await controller.updateItemNote(controller.items()[0], 'Nota salva');
    expect(service.updateItemNote).toHaveBeenCalledWith('list-1', 'item-1', 'Nota salva');
    expect(controller.items()[0]).toEqual(
      jasmine.objectContaining({ note: 'Nota salva', orderKey: 'a0' }),
    );
    expect(controller.items()[1].note).toBeUndefined();

    controller.notifyReorder({ item: controller.items()[0] as any, nextOrderKey: 'c0' });
    await new Promise((resolve) => setTimeout(resolve, 550));
    expect(controller.items()[0]).toEqual(
      jasmine.objectContaining({ note: 'Nota salva', orderKey: 'b0' }),
    );
  });
});
