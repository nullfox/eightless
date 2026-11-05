import { Toaster as Sonner, type ToasterProps } from 'sonner';

/** Toasts follow the page theme (the `dark` class set in index.html). */
export function Toaster(props: ToasterProps) {
  const isDark =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  return (
    <Sonner
      theme={isDark ? 'dark' : 'light'}
      className="toaster group"
      position="top-center"
      {...props}
    />
  );
}
