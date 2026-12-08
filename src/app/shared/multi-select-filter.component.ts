import { Overlay, OverlayModule, OverlayRef } from '@angular/cdk/overlay';
import { TemplatePortal } from '@angular/cdk/portal';
import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  Output,
  TemplateRef,
  ViewChild,
  ViewContainerRef,
  inject
} from '@angular/core';
import { FormsModule } from '@angular/forms';

export interface MultiSelectOption {
  /** Value sent to the backend. */
  value: string;
  /** Text shown in the list. */
  label: string;
  /** Optional secondary text (count, code, …). */
  hint?: string;
}

/**
 * Reusable multi-select filter: a funnel button that opens a searchable checkbox
 * list. The parent owns the selection and is notified through `applied` when the
 * user confirms, so it can re-query the backend right away.
 */
@Component({
  selector: 'app-multi-select-filter',
  standalone: true,
  imports: [CommonModule, FormsModule, OverlayModule],
  templateUrl: './multi-select-filter.component.html',
  styleUrl: './multi-select-filter.component.css'
})
export class MultiSelectFilterComponent implements OnDestroy {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly overlay = inject(Overlay);
  private readonly viewContainerRef = inject(ViewContainerRef);

  @ViewChild('trigger') private trigger?: ElementRef<HTMLButtonElement>;
  @ViewChild('panelTemplate') private panelTemplate?: TemplateRef<unknown>;

  @Input() label = 'Filter';
  @Input() icon = 'fa-solid fa-filter';
  @Input() searchPlaceholder = 'Search…';
  @Input() searchable = true;
  @Input() disabled = false;
  @Input() emptyText = 'No options';
  /** Table-header mode: renders only the funnel icon (label stays available to screen readers). */
  @Input() iconOnly = false;
  /** Which edge of the trigger the panel aligns to. */
  @Input() align: 'start' | 'end' = 'end';
  /** Options shown above the checkbox list (e.g. Active / Inactive). */
  @Input() options: MultiSelectOption[] = [];

  @Input() set selected(value: string[] | null | undefined) {
    this._selected = [...(value ?? [])];
    if (!this.open) {
      this.draft = new Set(this._selected);
    }
  }
  get selected(): string[] {
    return this._selected;
  }

  @Output() applied = new EventEmitter<string[]>();

  open = false;
  search = '';

  private _selected: string[] = [];
  private draft = new Set<string>();
  private overlayRef: OverlayRef | null = null;

  get filteredOptions(): MultiSelectOption[] {
    const term = this.search.trim().toLowerCase();
    if (!term) {
      return this.options;
    }
    return this.options.filter(
      (option) => option.label.toLowerCase().includes(term) || option.value.toLowerCase().includes(term)
    );
  }

  get activeCount(): number {
    return this._selected.length;
  }

  get draftCount(): number {
    return this.draft.size;
  }

  get allFilteredSelected(): boolean {
    const options = this.filteredOptions;
    return options.length > 0 && options.every((option) => this.draft.has(option.value));
  }

  toggleOpen(): void {
    if (this.disabled) {
      return;
    }
    if (this.open) {
      this.close();
      return;
    }
    this.search = '';
    this.draft = new Set(this._selected);
    this.open = true;
    this.attachPanel();
  }

  close(): void {
    if (!this.open) {
      return;
    }
    this.open = false;
    this.search = '';
    this.overlayRef?.dispose();
    this.overlayRef = null;
  }

  ngOnDestroy(): void {
    this.close();
  }

  /**
   * The panel lives in a CDK overlay attached to the document body. Rendering it inside the
   * trigger would let a card's `backdrop-filter`/hover transform become its containing block,
   * which clipped the panel and made it jump while opening.
   */
  private attachPanel(): void {
    const trigger = this.trigger?.nativeElement;
    const template = this.panelTemplate;
    if (!trigger || !template || this.overlayRef) {
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const panelWidth = Math.min(300, window.innerWidth - 24);
    const spaceLeft = rect.left;
    const spaceRight = window.innerWidth - rect.right;

    let originX: 'start' | 'end' = this.align;
    if (this.align === 'start' && spaceRight < panelWidth && spaceLeft > spaceRight) {
      originX = 'end';
    } else if (this.align === 'end' && spaceLeft < panelWidth && spaceRight > spaceLeft) {
      originX = 'start';
    }
    const fallbackX: 'start' | 'end' = originX === 'start' ? 'end' : 'start';

    const positionStrategy = this.overlay
      .position()
      .flexibleConnectedTo(trigger)
      .withPush(true)
      .withLockedPosition(false)
      .withViewportMargin(12)
      .withPositions([
        { originX, originY: 'bottom', overlayX: originX, overlayY: 'top', offsetY: 6 },
        { originX, originY: 'top', overlayX: originX, overlayY: 'bottom', offsetY: -6 },
        { originX: fallbackX, originY: 'bottom', overlayX: fallbackX, overlayY: 'top', offsetY: 6 },
        { originX: fallbackX, originY: 'top', overlayX: fallbackX, overlayY: 'bottom', offsetY: -6 }
      ]);

    this.overlayRef = this.overlay.create({
      positionStrategy,
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      panelClass: 'msf-overlay-pane',
      hasBackdrop: false
    });
    this.overlayRef.attach(new TemplatePortal(template, this.viewContainerRef));
  }

  isChecked(value: string): boolean {
    return this.draft.has(value);
  }

  toggle(value: string): void {
    const next = new Set(this.draft);
    if (next.has(value)) {
      next.delete(value);
    } else {
      next.add(value);
    }
    this.draft = next;
  }

  toggleAll(): void {
    const options = this.filteredOptions;
    const next = new Set(this.draft);
    if (options.every((option) => next.has(option.value))) {
      options.forEach((option) => next.delete(option.value));
    } else {
      options.forEach((option) => next.add(option.value));
    }
    this.draft = next;
  }

  clearDraft(): void {
    this.draft = new Set();
  }

  apply(): void {
    const values = this.options.map((option) => option.value).filter((value) => this.draft.has(value));
    this._selected = values;
    this.close();
    this.applied.emit(values);
  }

  trackByValue(_: number, option: MultiSelectOption): string {
    return option.value;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node;
    if (this.open && !this.host.nativeElement.contains(target) && !this.overlayRef?.overlayElement.contains(target)) {
      this.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.open) {
      this.close();
    }
  }
}
