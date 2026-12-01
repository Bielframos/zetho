import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiStatusPicker, PickerStatus } from './status-picker';

@Component({
  imports: [UiStatusPicker],
  template: `<ui-status-picker
    [status]="status()"
    [busy]="busy()"
    [released]="released()"
    (picked)="picks.push($event)"
  />`,
})
class Host {
  status = signal<string | null>(null);
  busy = signal(false);
  released = signal(true);
  picks: PickerStatus[] = [];
}

describe('UiStatusPicker', () => {
  let fixture: ComponentFixture<Host>;
  const buttons = () =>
    Array.from(
      fixture.nativeElement.querySelectorAll('button'),
    ) as HTMLButtonElement[];

  beforeEach(() => {
    fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
  });

  it('shows the four statuses in a row, in the page order', () => {
    expect(buttons().map((b) => b.textContent!.trim())).toEqual([
      'Zerei',
      'Biblioteca',
      'Jogando',
      'Dropei',
    ]);
  });

  it('marks only the current status as pressed', () => {
    fixture.componentInstance.status.set('playing');
    fixture.detectChanges();
    expect(buttons().map((b) => b.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'true',
      'false',
    ]);
  });

  it('emits the tapped status', () => {
    buttons()[3].click();
    expect(fixture.componentInstance.picks).toEqual(['dropped']);
  });

  it('disables every status while busy or before the release', () => {
    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    expect(buttons().every((b) => b.disabled)).toBeTrue();
    fixture.componentInstance.busy.set(false);
    fixture.componentInstance.released.set(false);
    fixture.detectChanges();
    expect(buttons().every((b) => b.disabled)).toBeTrue();
    buttons()[0].click();
    expect(fixture.componentInstance.picks).toEqual([]);
  });

  it('focuses the first available status', () => {
    document.body.append(fixture.nativeElement);
    fixture.debugElement.children[0].componentInstance.focusFirst();
    expect(document.activeElement).toBe(buttons()[0]);
    fixture.nativeElement.remove();
  });
});
