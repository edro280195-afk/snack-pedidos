import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Un celular que se acerca, lee el código y abre el pedido: enseña qué hacer sin decirlo. Es adorno y no se lee en voz alta. */
@Component({
  selector: 'app-scan-phone',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  styleUrl: './scan-phone.css',
  template: `
    <svg viewBox="0 0 120 220">
      <rect class="shadow" y="8" width="120" height="212" rx="25" />
      <rect width="120" height="212" rx="25" fill="var(--tinta)" />
      <rect x="7" y="7" width="106" height="198" rx="19" fill="var(--agua-suave)" />
      <g fill="none" stroke="var(--azul)" stroke-width="5" stroke-linecap="round">
        <path
          d="M24 74v-9a7 7 0 0 1 7-7h9M80 58h9a7 7 0 0 1 7 7v9M96 114v9a7 7 0 0 1-7 7h-9M40 130h-9a7 7 0 0 1-7-7v-9"
        />
      </g>
      <path
        fill="var(--tinta)"
        fill-rule="evenodd"
        d="M37 71h18v18H37zm5 5v8h8v-8zM65 71h18v18H65zm5 5v8h8v-8zM37 99h18v18H37zm5 5v8h8v-8zM65 99h7v7h-7zM76 110h7v7h-7zM76 99h7v5h-7zM65 112h5v5h-5z"
      />
      <circle cx="60" cy="168" r="14" fill="var(--blanco)" stroke="var(--tinta)" stroke-width="4" />
      <g class="opened">
        <rect x="7" y="7" width="106" height="198" rx="19" fill="var(--agua)" />
        <rect x="21" y="44" width="78" height="54" rx="17" fill="var(--blanco)" />
        <text x="60" y="83" fill="var(--tinta)">{{ number() }}</text>
        <path d="M34 126h52" stroke="var(--tinta)" stroke-width="4" opacity="0.3" />
        <circle cx="32" cy="126" r="10" fill="var(--tinta)" />
        <path
          d="M27.500 126.500l3 3 6-6.500"
          fill="none"
          stroke="var(--blanco)"
          stroke-width="3"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <circle
          cx="60"
          cy="126"
          r="10"
          fill="var(--blanco)"
          stroke="var(--tinta)"
          stroke-width="4"
        />
        <circle cx="88" cy="126" r="10" fill="var(--blanco)" opacity="0.7" />
        <rect x="21" y="152" width="78" height="34" rx="11" fill="var(--blanco)" />
      </g>
      <rect x="45" y="14" width="30" height="8" rx="4" fill="var(--tinta)" />
    </svg>
  `,
})
export class ScanPhone {
  readonly number = input.required<string>();
}
