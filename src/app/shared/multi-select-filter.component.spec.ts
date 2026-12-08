import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MultiSelectFilterComponent } from './multi-select-filter.component';

describe('MultiSelectFilterComponent', () => {
  let fixture: ComponentFixture<MultiSelectFilterComponent>;
  let component: MultiSelectFilterComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [MultiSelectFilterComponent] }).compileComponents();
    fixture = TestBed.createComponent(MultiSelectFilterComponent);
    component = fixture.componentInstance;
    component.options = [
      { value: 'ACTIVE', label: 'Active' },
      { value: 'INACTIVE', label: 'Inactive' }
    ];
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('opens the panel in a document-level overlay so a table cannot clip it', () => {
    (fixture.nativeElement.querySelector('.msf-trigger') as HTMLButtonElement).click();
    fixture.detectChanges();

    const panel = document.querySelector('.msf-panel');
    expect(panel).not.toBeNull();
    expect(fixture.nativeElement.contains(panel)).toBeFalse();
    expect(document.querySelector('.cdk-overlay-container')?.contains(panel!)).toBeTrue();
  });

  it('closes the overlay when the panel is dismissed', () => {
    component.toggleOpen();
    fixture.detectChanges();
    expect(document.querySelector('.msf-panel')).not.toBeNull();

    component.close();
    fixture.detectChanges();
    expect(document.querySelector('.msf-panel')).toBeNull();
  });

  it('uses the fixed CDK overlay container so the panel is positioned against the viewport', () => {
    component.toggleOpen();
    fixture.detectChanges();

    const container = document.querySelector('.cdk-overlay-container') as HTMLElement;
    expect(container).not.toBeNull();
    expect(getComputedStyle(container).position).toBe('fixed');
  });

  it('renders only the funnel icon in table-header mode', () => {
    fixture.componentRef.setInput('iconOnly', true);
    fixture.detectChanges();

    const trigger = fixture.nativeElement.querySelector('.msf-trigger') as HTMLButtonElement;
    expect(trigger.querySelector('.msf-trigger-label')).toBeNull();
    expect(trigger.querySelector('.msf-caret')).toBeNull();
    expect(trigger.getAttribute('aria-label')).toContain('Filter');
  });
});
