import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SocialApi } from '../../../../shared/infra/social-api';
import { AuthStore } from '../../auth.store';
import { ProfileSharing } from './profile-sharing';

const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('ProfileSharing', () => {
  let request: jasmine.Spy;

  async function render() {
    request = jasmine.createSpy('request').and.resolveTo({ allowed: true });
    TestBed.configureTestingModule({
      imports: [ProfileSharing],
      providers: [
        { provide: SocialApi, useValue: { request } },
        { provide: AuthStore, useValue: { user: signal({ $id: 'u1' }) } },
      ],
    });
    const fixture = TestBed.createComponent(ProfileSharing);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    return fixture;
  }

  it('titula a seção como Divulgação e liga a seção ao título', async () => {
    const fixture = await render();
    const h2 = fixture.nativeElement.querySelector('h2') as HTMLElement;
    expect(h2.textContent?.trim()).toBe('Divulgação');
    expect(fixture.nativeElement.querySelector('section').getAttribute('aria-labelledby')).toBe(h2.id);
    expect(h2.className).not.toContain('text-2xl');
  });

  it('Salvar fica à direita e o status aparece na mesma linha do botão', async () => {
    const fixture = await render();
    const button = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Salvar',
    )!;
    expect(button.parentElement!.className).toContain('justify-end');
    button.click();
    await flush();
    fixture.detectChanges();
    const status = fixture.nativeElement.querySelector('[role="status"]') as HTMLElement;
    expect(status.textContent).toContain('Salvo.');
    expect(status.parentElement).toBe(button.parentElement);
    expect(request).toHaveBeenCalledWith('profile/me/profile-sharing', 'PATCH', { allowed: true }, jasmine.any(Function));
  });
});
