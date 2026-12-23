import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiModal } from './modal';

describe('UiModal no servidor', () => {
  it('renderiza sem chamar a API nativa de dialog do navegador', () => {
    const close = spyOn(HTMLDialogElement.prototype, 'close');
    const open = spyOn(HTMLDialogElement.prototype, 'showModal');
    TestBed.configureTestingModule({
      providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
    });
    const fixture = TestBed.createComponent(UiModal);
    fixture.componentRef.setInput('title', 'Como funciona');
    fixture.componentRef.setInput('isOpen', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('isOpen', true);
    fixture.detectChanges();
    expect(close).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
});
