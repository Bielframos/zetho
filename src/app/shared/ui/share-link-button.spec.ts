import { DOCUMENT } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiShareLinkButton } from './share-link-button';

describe('UiShareLinkButton', () => {
  let fixture: ComponentFixture<UiShareLinkButton>;
  let navigatorStub: Record<string, any>;

  function render() {
    const realDocument = document;
    const fakeDocument = new Proxy(realDocument, {
      get(target, prop) {
        if (prop === 'defaultView') return { navigator: navigatorStub };
        const value = Reflect.get(target, prop, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    TestBed.configureTestingModule({
      providers: [{ provide: DOCUMENT, useValue: fakeDocument }],
    });
    fixture = TestBed.createComponent(UiShareLinkButton);
    fixture.componentRef.setInput('url', 'https://app.test/noticias/x');
    fixture.componentRef.setInput('title', 'Título');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  async function click(root: HTMLElement) {
    root.querySelector('button')!.click();
    // Sem whenStable: ele esperaria o timer que desfaz o "Link copiado".
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  it('uses the native share sheet when available', async () => {
    navigatorStub = {
      share: jasmine.createSpy('share').and.resolveTo(),
      clipboard: { writeText: jasmine.createSpy('writeText') },
    };
    const root = render();
    await click(root);
    expect(navigatorStub['share']).toHaveBeenCalledWith({
      url: 'https://app.test/noticias/x',
      title: 'Título',
    });
    expect(navigatorStub['clipboard'].writeText).not.toHaveBeenCalled();
  });

  it('does nothing else when the person closes the native sheet', async () => {
    navigatorStub = {
      share: jasmine
        .createSpy('share')
        .and.rejectWith(Object.assign(new Error('x'), { name: 'AbortError' })),
      clipboard: { writeText: jasmine.createSpy('writeText') },
    };
    const root = render();
    await click(root);
    expect(navigatorStub['clipboard'].writeText).not.toHaveBeenCalled();
    expect(root.textContent).not.toContain('Link copiado');
  });

  it('copies the link without the native API and confirms it', async () => {
    navigatorStub = {
      clipboard: { writeText: jasmine.createSpy('writeText').and.resolveTo() },
    };
    const root = render();
    await click(root);
    expect(navigatorStub['clipboard'].writeText).toHaveBeenCalledWith(
      'https://app.test/noticias/x',
    );
    expect(root.querySelector('button')?.textContent).toContain('Link copiado');
    expect(root.querySelector('[aria-live]')?.textContent).toContain('Link copiado');
  });

  it('shows the link selected for manual copy when the clipboard is blocked', async () => {
    navigatorStub = {
      clipboard: {
        writeText: jasmine.createSpy('writeText').and.rejectWith(new Error('denied')),
      },
    };
    const root = render();
    await click(root);
    const field = root.querySelector('input') as HTMLInputElement;
    expect(field.value).toBe('https://app.test/noticias/x');
    expect(field.readOnly).toBeTrue();
  });
});
