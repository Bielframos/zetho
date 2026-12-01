import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthStore } from '../../../core/auth/auth.store';
import { SafetyService } from '../../../core/safety/safety.service';
import { NotificationStore } from '../../../core/system/notifications/notification.store';
import { ReportAction } from './report-action';
import { REPORT_REASONS } from '../../../core/safety/safety.types';

@Component({
  imports: [ReportAction],
  template: `<app-report-action targetType="review" targetId="r-bia" [ownerProfileId]="owner()" subject="a review de @bia" />`,
})
class Host {
  owner = signal<string | null>('p-bia');
}

describe('Denunciar conteúdo', () => {
  const user = signal<any>({ $id: 'u-ana' });
  const profile = signal<any>({ $id: 'p-ana' });
  let safety: jasmine.SpyObj<SafetyService>;
  let toasts: jasmine.SpyObj<NotificationStore>;
  let fixture: ComponentFixture<Host>;

  const el = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const radio = (reason: string) =>
    el().querySelectorAll<HTMLInputElement>('input[type="radio"]')[
      REPORT_REASONS.findIndex((option) => option.value === reason)
    ];
  const submitButton = () =>
    [...el().querySelectorAll<HTMLButtonElement>('dialog footer button')].find((button) =>
      button.textContent?.includes('Enviar denúncia'),
    )!;

  beforeEach(async () => {
    user.set({ $id: 'u-ana' });
    profile.set({ $id: 'p-ana' });
    safety = jasmine.createSpyObj<SafetyService>('SafetyService', ['report']);
    safety.report.and.resolveTo({ status: 'received' });
    toasts = jasmine.createSpyObj<NotificationStore>('NotificationStore', ['show']);
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: { user, profile, isAuthenticated: () => !!user() } },
        { provide: SafetyService, useValue: safety },
        { provide: NotificationStore, useValue: toasts },
      ],
    });
    fixture = TestBed.createComponent(Host);
    await settle();
  });

  const openDialog = async () => {
    el().querySelector<HTMLButtonElement>('button[aria-label="Denunciar a review de @bia"]')!.click();
    await settle();
  };

  it('fica escondida para visitantes e para o autor', async () => {
    expect(el().querySelector('button[aria-label^="Denunciar"]')).not.toBeNull();
    fixture.componentInstance.owner.set('p-ana');
    await settle();
    expect(el().querySelector('button[aria-label^="Denunciar"]')).toBeNull();
    fixture.componentInstance.owner.set('p-bia');
    user.set(null);
    await settle();
    expect(el().querySelector('button[aria-label^="Denunciar"]')).toBeNull();
  });

  it('exige um motivo antes de enviar', async () => {
    await openDialog();
    submitButton().click();
    await settle();
    expect(safety.report).not.toHaveBeenCalled();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Escolha um motivo');
  });

  it('envia motivo e observação e confirma com um aviso', async () => {
    await openDialog();
    radio('harassment').click();
    const note = el().querySelector<HTMLTextAreaElement>('textarea')!;
    note.value = 'xingou nos comentários';
    note.dispatchEvent(new Event('input'));
    await settle();
    submitButton().click();
    await settle();
    expect(safety.report).toHaveBeenCalledWith({
      targetType: 'review',
      targetId: 'r-bia',
      reason: 'harassment',
      note: 'xingou nos comentários',
    });
    expect(toasts.show).toHaveBeenCalledWith(jasmine.objectContaining({ type: 'success' }));
    expect(el().querySelector('dialog')).toBeNull();
  });

  it('avisa quando a pessoa já tinha denunciado o mesmo item', async () => {
    safety.report.and.resolveTo({ status: 'already_reported' });
    await openDialog();
    radio('spam').click();
    await settle();
    submitButton().click();
    await settle();
    expect(toasts.show).toHaveBeenCalledWith(
      jasmine.objectContaining({ type: 'info', message: jasmine.stringContaining('já tinha denunciado') }),
    );
  });

  it('explica o limite diário sem fechar o formulário', async () => {
    safety.report.and.rejectWith(new Error(JSON.stringify({ statusCode: 429, message: 'limite' })));
    await openDialog();
    radio('spam').click();
    await settle();
    submitButton().click();
    await settle();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('últimas 24 horas');
    expect(el().querySelector('dialog')).not.toBeNull();
  });
});
