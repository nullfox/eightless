// jsdom has no ResizeObserver; Radix (slider, switch) and Recharts need one. Import for its effect.
class ResizeObserverStub {
  observe(): void {
    // Sizes never change in jsdom.
  }
  unobserve(): void {
    // Nothing is observed.
  }
  disconnect(): void {
    // Nothing is observed.
  }
}

if (!('ResizeObserver' in globalThis)) globalThis.ResizeObserver = ResizeObserverStub;
