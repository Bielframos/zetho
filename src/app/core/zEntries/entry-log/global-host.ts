import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import {
  ApplicationRef,
  createComponent,
  inject,
  PLATFORM_ID,
  Type,
} from '@angular/core';

/** Um host declarado em template se registra aqui e dispensa a montagem. */
export abstract class GlobalHostRegistry {
  private hosts = 0;
  get registered(): boolean {
    return this.hosts > 0;
  }
  /** Chamado pelo host; devolve a função que o remove ao ser destruído. */
  register(): () => void {
    this.hosts++;
    let active = true;
    return () => {
      if (active) this.hosts--;
      active = false;
    };
  }
}

/**
 * Monta um componente uma única vez no `<body>`, fora de qualquer template,
 * para que diálogos globais funcionem sem tocar no shell do app. No servidor
 * não monta nada. Deve ser criado em contexto de injeção.
 */
export function globalHost<T>(component: Type<T>, registry: GlobalHostRegistry) {
  const appRef = inject(ApplicationRef);
  const document = inject(DOCUMENT);
  const browser = isPlatformBrowser(inject(PLATFORM_ID));
  return {
    ensure(): boolean {
      if (!browser) return false;
      if (registry.registered) return true;
      // O componente se registra no construtor e fica montado para sempre.
      const ref = createComponent(component, {
        environmentInjector: appRef.injector,
      });
      appRef.attachView(ref.hostView);
      document.body.appendChild(ref.location.nativeElement);
      ref.changeDetectorRef.detectChanges();
      return true;
    },
  };
}
