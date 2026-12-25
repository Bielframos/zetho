import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ConnectedAppsService } from '../../../connected-apps/connected-apps.service';
import { NotificationStore } from '../../../system/notifications/notification.store';
import { AuthStore } from '../../auth.store';
import { ConnectedApps } from './connected-apps';

describe('ConnectedApps', () => {
  const app = { id: 'g1', client: 'ChatGPT', connectedAt: '2026-01-02T00:00:00Z', scopes: [] };
  let apps: jasmine.SpyObj<ConnectedAppsService>;
  const user = signal<{ $id: string } | null>({ $id: 'u1' });

  async function render() {
    TestBed.configureTestingModule({
      imports: [ConnectedApps],
      providers: [
        { provide: AuthStore, useValue: { user } },
        { provide: NotificationStore, useValue: { show: () => {} } },
        { provide: ConnectedAppsService, useValue: apps },
      ],
    });
    const fixture = TestBed.createComponent(ConnectedApps);
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await settle();
    return { el: fixture.nativeElement as HTMLElement, settle };
  }

  beforeEach(() => {
    user.set({ $id: 'u1' });
    apps = jasmine.createSpyObj('ConnectedAppsService', ['list', 'disconnect']);
    apps.list.and.resolveTo({ items: [app] });
    apps.disconnect.and.resolveTo();
  });

  it('desconecta e tira o aplicativo da lista', async () => {
    const { el, settle } = await render();
    const button = el.querySelector<HTMLButtonElement>('button')!;
    expect(button.getAttribute('aria-label')).toBe('Desconectar ChatGPT');
    button.click();
    await settle();
    expect(apps.disconnect).toHaveBeenCalledOnceWith('g1');
    expect(el.textContent).toContain('Nenhum aplicativo conectado.');
  });

  it('mantém o aplicativo quando a API falha', async () => {
    apps.disconnect.and.rejectWith(new Error('x'));
    const { el, settle } = await render();
    el.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect(el.textContent).toContain('ChatGPT');
  });

  it('ignora a resposta da conta anterior', async () => {
    let answer!: (value: { items: (typeof app)[] }) => void;
    apps.list.and.returnValues(
      new Promise((resolve) => (answer = resolve)),
      Promise.resolve({ items: [] }),
    );
    const rendering = render();
    await Promise.resolve();
    user.set({ $id: 'u2' });
    const { el, settle } = await rendering;
    await settle();
    answer({ items: [app] });
    await settle();
    expect(el.textContent).not.toContain('ChatGPT');
  });
});
